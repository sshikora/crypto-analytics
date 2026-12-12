import Anthropic from '@anthropic-ai/sdk';
import { GraphQLError } from 'graphql';
import { AgentAnswer, askAgent } from '../ai/agent';
import { liveData } from '../ai/agentData';
import { costUsd } from '../ai/pricing';
import { DAILY_QUESTION_LIMIT, dynamoUsage, UsageStore } from '../ai/usage';

export const MAX_QUESTION_LENGTH = 500;
// Under CloudFront's 60-second origin timeout, so a slow answer fails with a message rather than a gateway error
const DEADLINE_MS = 50_000;
const SSM_PLACEHOLDER = 'set-by-deploy-workflow';

// The server sets user to the verified Cognito user, or null without a valid token
type Context = { user: { sub: string } | null };

export interface AgentDeps {
  available(): boolean;
  ask(question: string): Promise<AgentAnswer>;
  usage: UsageStore;
  now(): Date;
}

let client: Anthropic | undefined;

// Read at call time: the key arrives from SSM when the task starts, and dotenv loads it locally
const liveDeps: AgentDeps = {
  available: () => {
    const key = process.env.CQL_ANTHROPIC_API_KEY;
    return !!key && key !== SSM_PLACEHOLDER && !!process.env.DYNAMODB_AGENT_USAGE_TABLE;
  },
  ask: question => {
    client ??= new Anthropic({ apiKey: process.env.CQL_ANTHROPIC_API_KEY, maxRetries: 1, timeout: 30_000 });
    return askAgent(question, { client, data: liveData, maxIterations: 6 });
  },
  usage: dynamoUsage,
  now: () => new Date(),
};

function userIdFrom(context: Context): string {
  if (!context.user) {
    throw new GraphQLError('Sign in to ask questions.', { extensions: { code: 'UNAUTHENTICATED' } });
  }
  return context.user.sub;
}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new GraphQLError('That question took too long to answer. Try a narrower one.', { extensions: { code: 'TIMEOUT' } })),
      ms
    );
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// What the reader sees when the agent stopped without a finished answer
function answerText(result: AgentAnswer): string {
  if (result.stopReason === 'end_turn' && result.answer) return result.answer;
  if (result.stopReason === 'refusal') return "I can't help with that question. Try asking about a coin's risk figures.";
  return "I couldn't finish answering that one. Try asking about fewer coins at once.";
}

export function createAgentResolvers(deps: AgentDeps = liveDeps) {
  const today = () => deps.now().toISOString().slice(0, 10);

  return {
    Query: {
      agentQuota: async (_: unknown, __: unknown, context: Context) => {
        const userId = userIdFrom(context);
        const available = deps.available();
        const used = available ? await deps.usage.used(userId, today()) : 0;
        return { available, limit: DAILY_QUESTION_LIMIT, remaining: Math.max(0, DAILY_QUESTION_LIMIT - used) };
      },
    },

    Mutation: {
      askAgent: async (_: unknown, { question }: { question: string }, context: Context) => {
        const userId = userIdFrom(context);
        if (!deps.available()) {
          throw new GraphQLError('The risk agent is not available right now.', { extensions: { code: 'UNAVAILABLE' } });
        }
        const text = question.trim();
        if (!text || text.length > MAX_QUESTION_LENGTH) {
          throw new GraphQLError(`Ask a question of up to ${MAX_QUESTION_LENGTH} characters.`, {
            extensions: { code: 'BAD_USER_INPUT' },
          });
        }
        const day = today();
        if (!(await deps.usage.take(userId, day, DAILY_QUESTION_LIMIT))) {
          throw new GraphQLError(`You've asked ${DAILY_QUESTION_LIMIT} questions today. The limit resets at midnight UTC.`, {
            extensions: { code: 'DAILY_LIMIT' },
          });
        }

        const started = Date.now();
        const result = await withDeadline(deps.ask(text), DEADLINE_MS);
        // Token counts and cost for the spend dashboard; neither the question nor the user is logged
        console.log(
          JSON.stringify({
            event: 'agent_answer',
            model: result.model,
            stopReason: result.stopReason,
            requests: result.requests,
            tools: result.toolCalls.map(c => c.name),
            latencyMs: Date.now() - started,
            questionChars: text.length,
            ...result.usage,
            costUsd: costUsd(result.model, result.usage),
          })
        );

        const used = await deps.usage.used(userId, day);
        return {
          answer: answerText(result),
          complete: result.stopReason === 'end_turn' && !!result.answer,
          toolCalls: result.toolCalls.map(c => ({ name: c.name, input: JSON.stringify(c.input), ok: c.ok })),
          remaining: Math.max(0, DAILY_QUESTION_LIMIT - used),
        };
      },
    },
  };
}

export const agentResolvers = createAgentResolvers();

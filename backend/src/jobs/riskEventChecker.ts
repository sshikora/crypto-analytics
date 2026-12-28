import { loadMarketRisk } from '../services/riskService';
import { riskEventsForRule } from '../services/riskEventAlerts';
import { notificationService } from '../services/notificationService';
import { notificationEmailService } from '../services/notificationEmailService';
import { getVerifiedEmail } from '../services/userDirectoryService';
import { claimRuleSnapshot, getAllActiveRules } from '../db/notificationDynamodb';

// Runs with the crossover check every 5 minutes. Each rule handles each nightly snapshot once: rules already past
// the latest snapshot are skipped without a write, and the claim decides between overlapping checkers.
export async function runRiskEventChecker(): Promise<number> {
  const market = await loadMarketRisk();
  if (!market) return 0;

  const due = (await getAllActiveRules()).filter(
    rule => rule.ruleType === 'RISK_EVENT' && (rule.lastSnapshotChecked ?? rule.createdAt) < market.computedAt
  );

  let sent = 0;
  for (const rule of due) {
    try {
      const events = riskEventsForRule(rule, market);
      const claimed = await claimRuleSnapshot(rule.ruleId, market.computedAt, events.length > 0);
      if (!claimed || events.length === 0) continue;

      const notification = await notificationService.createFromRiskEvents(rule, events, new Date().toISOString());
      sent++;
      console.log(`[RiskEventChecker] ${events.length} risk change(s) for ${rule.coinSymbol} (rule: ${rule.ruleId})`);

      if (rule.emailEnabled) {
        const userEmail = await getVerifiedEmail(rule.userId);
        if (userEmail) {
          await notificationEmailService.sendRiskEventAlert(userEmail, rule.userId, notification);
        } else {
          console.log(`[RiskEventChecker] No verified email for user ${rule.userId}, skipping email`);
        }
      }
    } catch (error) {
      console.error(`[RiskEventChecker] Error processing rule ${rule.ruleId}:`, error);
    }
  }
  return sent;
}

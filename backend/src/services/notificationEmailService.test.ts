import { describe, it, expect, beforeEach, vi } from 'vitest';
import { notificationEmailService } from './notificationEmailService';
import * as emailService from './emailService';
import * as notificationDb from '../db/notificationDynamodb';

vi.mock('./emailService');
vi.mock('../db/notificationDynamodb');

describe('NotificationEmailService', () => {
  const mockNotification = {
    notificationId: 'notification-123',
    userId: 'user-123',
    ruleId: 'rule-123',
    coinId: 'bitcoin',
    coinSymbol: 'BTC',
    crossoverType: 'GOLDEN_CROSS' as const,
    maPeriods: [7, 21],
    priceAtCrossover: 50000,
    maValuesAtCrossover: { ma7: 49000, ma21: 48000 },
    isRead: false,
    emailSent: false,
    triggeredAt: '2024-01-01T12:00:00Z',
    createdAt: '2024-01-01T12:00:00Z',
  };

  const mockRule = {
    ruleId: 'rule-123',
    userId: 'user-123',
    coinId: 'bitcoin',
    coinSymbol: 'BTC',
    ruleType: 'MA_CROSSOVER' as const,
    maPeriods: [7, 21],
    crossDirection: 'BOTH' as const,
    inAppEnabled: true,
    emailEnabled: true,
    isActive: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DOMAIN_NAME = 'cryptoquantlab.com';
  });

  describe('sendCrossoverAlert', () => {
    it('should send email successfully', async () => {
      vi.mocked(emailService.emailService.sendEmail).mockResolvedValue(undefined);
      vi.mocked(notificationDb.markNotificationEmailSent).mockResolvedValue(undefined);

      const result = await notificationEmailService.sendCrossoverAlert(
        'user@example.com',
        'user-123',
        mockNotification,
        mockRule
      );

      expect(result).toBe(true);
      expect(emailService.emailService.sendEmail).toHaveBeenCalled();
      expect(notificationDb.markNotificationEmailSent).toHaveBeenCalledWith('notification-123');
    });

    it('should not send if email disabled in rule', async () => {
      const ruleWithoutEmail = { ...mockRule, emailEnabled: false };

      const result = await notificationEmailService.sendCrossoverAlert(
        'user@example.com',
        'user-123',
        mockNotification,
        ruleWithoutEmail
      );

      expect(result).toBe(false);
      expect(emailService.emailService.sendEmail).not.toHaveBeenCalled();
    });

    it('should handle email sending errors', async () => {
      vi.mocked(emailService.emailService.sendEmail).mockRejectedValue(
        new Error('Email failed')
      );

      const result = await notificationEmailService.sendCrossoverAlert(
        'user@example.com',
        'user-123',
        mockNotification,
        mockRule
      );

      expect(result).toBe(false);
    });
  });

  describe('generatePreview', () => {
    it('should generate HTML and text preview for GOLDEN_CROSS', () => {
      const preview = notificationEmailService.generatePreview(mockNotification);

      expect(preview.html).toContain('Golden Cross');
      expect(preview.html).toContain('BTC');
      expect(preview.html).toContain('$50,000.00');
      expect(preview.text).toContain('Golden Cross');
      expect(preview.text).toContain('BTC');
    });

    it('should generate preview for DEATH_CROSS', () => {
      const deathCrossNotification = {
        ...mockNotification,
        crossoverType: 'DEATH_CROSS' as const,
      };

      const preview = notificationEmailService.generatePreview(deathCrossNotification);

      expect(preview.html).toContain('Death Cross');
      expect(preview.text).toContain('Death Cross');
    });

    it('should generate preview for PRICE_ABOVE_MA', () => {
      const priceAboveNotification = {
        ...mockNotification,
        crossoverType: 'PRICE_ABOVE_MA' as const,
        maPeriods: [21],
      };

      const preview = notificationEmailService.generatePreview(priceAboveNotification);

      expect(preview.html).toContain('Price Crossed Above MA');
      expect(preview.text).toContain('Price Crossed Above MA');
    });

    it('should generate preview for PRICE_BELOW_MA', () => {
      const priceBelowNotification = {
        ...mockNotification,
        crossoverType: 'PRICE_BELOW_MA' as const,
        maPeriods: [21],
      };

      const preview = notificationEmailService.generatePreview(priceBelowNotification);

      expect(preview.html).toContain('Price Crossed Below MA');
      expect(preview.text).toContain('Price Crossed Below MA');
    });

    it('should format prices correctly', () => {
      const lowPriceNotification = {
        ...mockNotification,
        priceAtCrossover: 0.0001234,
      };

      const preview = notificationEmailService.generatePreview(lowPriceNotification);

      expect(preview.html).toContain('$0.000123');
    });

    it('links to the coin page by symbol, where its alerts are managed', () => {
      const preview = notificationEmailService.generatePreview(mockNotification);

      expect(preview.html).toContain('https://cryptoquantlab.com/crypto/BTC"');
      expect(preview.text).toContain('View details: https://cryptoquantlab.com/crypto/BTC');
      expect(preview.text).toContain('Manage notifications: https://cryptoquantlab.com/crypto/BTC');
      expect(preview.html).not.toContain('/crypto/bitcoin');
      expect(preview.html).not.toContain('/notifications');
    });
  });

  describe('risk change alerts', () => {
    // BTC on 2026-08-29 in the test fixtures: a loss beyond the VaR on the day volatility moved into the top third
    const riskNotification = {
      notificationId: 'notification-456',
      userId: 'user-123',
      ruleId: 'rule-456',
      coinId: 'bitcoin',
      coinSymbol: 'btc',
      maPeriods: [],
      maValuesAtCrossover: {},
      riskEvents: [
        { kind: 'varBreach' as const, date: '2026-08-29', dayReturn: -0.030492836906176324, valueAtRisk95: 0.02743273159455073 },
        { kind: 'volatilityHigh' as const, date: '2026-08-29', volatilityPercentile: 0.6868327402135231 },
      ],
      isRead: false,
      emailSent: false,
      triggeredAt: '2026-08-30T01:05:00Z',
      createdAt: '2026-08-30T01:05:00Z',
    };

    it('lists each change and links to the Risk tab and the methodology', () => {
      const { html, text } = notificationEmailService.generatePreview(riskNotification);

      for (const body of [html, text]) {
        expect(body).toContain(
          'Fell 3.0% on Aug 29, more than its one-day 95% VaR of 2.7%. Losses this large are expected about one day in 20.'
        );
        expect(body).toContain('30-day volatility moved into the top third of the past year (69th percentile).');
        expect(body).toContain('https://cryptoquantlab.com/crypto/BTC?tab=risk');
        expect(body).toContain('https://cryptoquantlab.com/methodology#backtesting');
        expect(body).toContain('https://cryptoquantlab.com/methodology#regime');
        expect(body).toContain("aren't trading advice");
      }
      expect(text).toContain('Manage alerts for BTC: https://cryptoquantlab.com/crypto/BTC');
    });

    it('links only the methodology sections for the changes reported', () => {
      const { text } = notificationEmailService.generatePreview({
        ...riskNotification,
        riskEvents: [riskNotification.riskEvents[1]],
      });

      expect(text).toContain('#regime');
      expect(text).not.toContain('#backtesting');
    });

    it('sends with a subject naming the coin and marks the email sent', async () => {
      vi.mocked(emailService.emailService.sendEmail).mockResolvedValue(undefined);

      const result = await notificationEmailService.sendRiskEventAlert('user@example.com', 'user-123', riskNotification);

      expect(result).toBe(true);
      expect(vi.mocked(emailService.emailService.sendEmail).mock.calls[0][0]).toMatchObject({
        to: 'user@example.com',
        subject: '2 risk changes for BTC overnight',
      });
      expect(notificationDb.markNotificationEmailSent).toHaveBeenCalledWith('notification-456');
    });

    it('returns false when sending fails', async () => {
      vi.mocked(emailService.emailService.sendEmail).mockRejectedValue(new Error('Email failed'));

      await expect(
        notificationEmailService.sendRiskEventAlert('user@example.com', 'user-123', riskNotification)
      ).resolves.toBe(false);
      expect(notificationDb.markNotificationEmailSent).not.toHaveBeenCalled();
    });
  });
});

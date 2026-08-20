// billing.js - One-time unlock for Inline app (Digital Goods + Payment Request)
(function () {
  const PRODUCT_ID = 'inline_full_unlock';

  // ─── LICENSE CODES ────────────────────────────────────────────────────────
  // 20 individual codes for club distribution.
  // Hand one code per club — they enter it in the "License code" field.
  // Comparison is case-insensitive and trims whitespace.
  //
  //  1. INLINE-CLUB-A2BF
  //  2. INLINE-CLUB-C3DG
  //  3. INLINE-CLUB-E4FH
  //  4. INLINE-CLUB-G5HJ
  //  5. INLINE-CLUB-K6LM
  //  6. INLINE-CLUB-N7PQ
  //  7. INLINE-CLUB-R8ST
  //  8. INLINE-CLUB-U9VW
  //  9. INLINE-CLUB-X2YZ
  // 10. INLINE-CLUB-B3CF
  // 11. INLINE-CLUB-D4EG
  // 12. INLINE-CLUB-F5GH
  // 13. INLINE-CLUB-H6JK
  // 14. INLINE-CLUB-J7KL
  // 15. INLINE-CLUB-L8MN
  // 16. INLINE-CLUB-M9NP
  // 17. INLINE-CLUB-P2QR
  // 18. INLINE-CLUB-Q3RT
  // 19. INLINE-CLUB-S4TU
  // 20. INLINE-CLUB-T5UV
  // ─────────────────────────────────────────────────────────────────────────
  const LICENSE_CODES = new Set([
    'INLINE-CLUB-A2BF',
    'INLINE-CLUB-C3DG',
    'INLINE-CLUB-E4FH',
    'INLINE-CLUB-G5HJ',
    'INLINE-CLUB-K6LM',
    'INLINE-CLUB-N7PQ',
    'INLINE-CLUB-R8ST',
    'INLINE-CLUB-U9VW',
    'INLINE-CLUB-X2YZ',
    'INLINE-CLUB-B3CF',
    'INLINE-CLUB-D4EG',
    'INLINE-CLUB-F5GH',
    'INLINE-CLUB-H6JK',
    'INLINE-CLUB-J7KL',
    'INLINE-CLUB-L8MN',
    'INLINE-CLUB-M9NP',
    'INLINE-CLUB-P2QR',
    'INLINE-CLUB-Q3RT',
    'INLINE-CLUB-S4TU',
    'INLINE-CLUB-T5UV',
  ]);

  const STORAGE_PREFIX = 'sInline_';
  // v2 key invalidates any unlock flags set by older app versions,
  // ensuring existing users go through the paywall on this release.
  const STORAGE_KEY_UNLOCKED = 'billingUnlocked_v2';
  const STORAGE_KEY_SOURCE = 'billingUnlockSource_v2';
  const PLAY_BILLING_METHOD = 'https://play.google.com/billing';

  function getStoredValue(key) {
    if (typeof AppStorage !== 'undefined' && AppStorage?.getItem) {
      return AppStorage.getItem(key);
    }
    return localStorage.getItem(STORAGE_PREFIX + key);
  }

  function setStoredValue(key, value) {
    if (typeof AppStorage !== 'undefined' && AppStorage?.setItem) {
      AppStorage.setItem(key, value);
      return;
    }
    localStorage.setItem(STORAGE_PREFIX + key, value);
  }

  App.billing = {
    productId: PRODUCT_ID,
    paywallActive: false,
    unlocked: false,
    service: null,
    _uiBound: false,

    async init() {
      this.bindUI();

      if (this.isLocallyUnlocked()) {
        this.unlock('local-cache');
        return true;
      }

      if (!this.isBillingEnvironment()) {
        this.enableFreeMode('no-billing-environment');
        return true;
      }

      const productExists = await this.detectProduct();
      if (!productExists) {
        this.enableFreeMode('product-not-found');
        return true;
      }

      this.paywallActive = true;

      const restored = await this.restorePurchase(true);
      if (restored) return true;

      this.lock();
      return false;
    },

    bindUI() {
      if (this._uiBound) return;
      this._uiBound = true;

      const buyBtn = document.getElementById('billingPurchaseBtn');
      const restoreBtn = document.getElementById('billingRestoreBtn');
      const licenseBtn = document.getElementById('billingLicenseBtn');
      const licenseInput = document.getElementById('billingLicenseInput');

      buyBtn?.addEventListener('click', () => this.purchase());
      restoreBtn?.addEventListener('click', () => this.restorePurchase(false));
      licenseBtn?.addEventListener('click', () => this.applyLicenseCode());
      licenseInput?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') this.applyLicenseCode();
      });
    },

    isBillingEnvironment() {
      return typeof window.getDigitalGoodsService === 'function' &&
             typeof window.PaymentRequest === 'function';
    },

    async detectProduct() {
      try {
        this.service = await window.getDigitalGoodsService(PLAY_BILLING_METHOD);
        if (!this.service || typeof this.service.getDetails !== 'function') {
          return false;
        }

        const details = await this.service.getDetails([this.productId]);
        if (!Array.isArray(details) || details.length === 0) {
          return false;
        }

        const product = details.find((item) => item?.itemId === this.productId);
        if (!product) return false;

        this.updatePriceDisplay(product);
        return true;
      } catch (error) {
        console.warn('[Billing] Product detection failed:', error);
        return false;
      }
    },

    updatePriceDisplay(product) {
      const priceNode = document.getElementById('billingPriceText');
      if (!priceNode || !product?.price) return;
      const formatted = product.price.value
        ? `${product.price.value} ${product.price.currency || ''}`.trim()
        : (product.price.formatted || '1 USD');
      priceNode.textContent = `One-time unlock: ${formatted}`;
    },

    async purchase() {
      if (!this.paywallActive || this.unlocked) return;
      const buyBtn = document.getElementById('billingPurchaseBtn');
      const originalLabel = buyBtn?.textContent || '';

      try {
        if (buyBtn) {
          buyBtn.disabled = true;
          buyBtn.textContent = 'Processing...';
        }

        const request = new PaymentRequest(
          [{
            supportedMethods: PLAY_BILLING_METHOD,
            data: { sku: this.productId }
          }],
          {
            total: {
              label: 'SmartHockey Inline Unlock',
              amount: { currency: 'USD', value: '1.00' }
            }
          }
        );

        const response = await request.show();
        const purchaseDetails = response?.details || {};
        const hasProof = Boolean(
          purchaseDetails.purchaseToken ||
          purchaseDetails.orderId ||
          purchaseDetails.purchaseState
        );

        if (typeof response?.complete === 'function') {
          await response.complete('success');
        }

        if (!hasProof) {
          const restored = await this.restorePurchase(true);
          if (!restored) {
            this.showMessage('Purchase could not be verified. Please use Restore Purchase.', 'error');
            return;
          }
        } else {
          setStoredValue(STORAGE_KEY_UNLOCKED, 'true');
          setStoredValue(STORAGE_KEY_SOURCE, 'purchase');
          this.unlock('purchase');
          this.showMessage('Purchase successful. App unlocked.', 'success');
        }
      } catch (error) {
        if (error?.name === 'AbortError') {
          this.showMessage('Purchase canceled.', 'info');
          return;
        }
        console.error('[Billing] Purchase failed:', error);
        this.showMessage('Purchase failed. Please try again.', 'error');
      } finally {
        if (buyBtn) {
          buyBtn.disabled = false;
          buyBtn.textContent = originalLabel || 'Unlock for 1 USD';
        }
      }
    },

    async restorePurchase(silent = false) {
      if (this.isLocallyUnlocked()) {
        this.unlock('local-cache');
        return true;
      }

      if (!this.paywallActive || !this.service || typeof this.service.listPurchases !== 'function') {
        if (!silent) this.showMessage('Restore unavailable in this environment.', 'error');
        return false;
      }

      try {
        const purchases = await this.service.listPurchases();
        const hasUnlock = Array.isArray(purchases) && purchases.some(
          (purchase) => purchase?.itemId === this.productId
        );

        if (!hasUnlock) {
          if (!silent) this.showMessage('No existing purchase found.', 'error');
          return false;
        }

        setStoredValue(STORAGE_KEY_UNLOCKED, 'true');
        setStoredValue(STORAGE_KEY_SOURCE, 'restore');
        this.unlock('restore');
        if (!silent) this.showMessage('Purchase restored successfully.', 'success');
        return true;
      } catch (error) {
        console.warn('[Billing] Restore failed:', error);
        if (!silent) this.showMessage('Restore failed. Please try again.', 'error');
        return false;
      }
    },

    applyLicenseCode() {
      const input = document.getElementById('billingLicenseInput');
      const value = (input?.value || '').trim();
      if (!value) {
        this.showMessage('Please enter a license code.', 'error');
        return;
      }

      if (!LICENSE_CODES.has(value.toUpperCase())) {
        this.showMessage('Invalid license code.', 'error');
        return;
      }

      setStoredValue(STORAGE_KEY_UNLOCKED, 'true');
      setStoredValue(STORAGE_KEY_SOURCE, 'license');
      this.unlock('license');
      this.showMessage('License code accepted. App unlocked.', 'success');
      if (input) input.value = '';
    },

    isLocallyUnlocked() {
      return getStoredValue(STORAGE_KEY_UNLOCKED) === 'true';
    },

    enableFreeMode(reason) {
      this.paywallActive = false;
      this.unlock(reason || 'free-mode');
    },

    lock() {
      this.unlocked = false;
      App.isBillingUnlocked = false;
      this.showPaywall(true);
    },

    unlock(source) {
      this.unlocked = true;
      App.isBillingUnlocked = true;
      this.showPaywall(false);
      if (source) {
        console.log(`[Billing] App unlocked (${source})`);
      }
    },

    showPaywall(visible) {
      const paywall = document.getElementById('billingPaywall');
      if (!paywall) return;
      paywall.style.display = visible ? 'flex' : 'none';
    },

    showMessage(message, type) {
      const node = document.getElementById('billingMessage');
      if (!node) return;
      node.textContent = message;
      node.className = `billing-message ${type || ''}`.trim();
    }
  };
})();

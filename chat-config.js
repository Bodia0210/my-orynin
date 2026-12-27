// Browser-safe URL and publishable key. Never put database passwords or secret keys here.
window.ORYNIN_CHAT_CONFIG = Object.freeze({
  // Pilot UI only; not a security boundary. Keep general rollout off until end-to-end verification.
  googleOAuthEnabled: new URLSearchParams(window.location.search).get('google-test') === '1',
  url: "https://velhkyeudugmcojlqyre.supabase.co",
  publishableKey: "sb_publishable_4eXPZOU9cOtmcfOtcteyOg_ai3p9HKK"
});

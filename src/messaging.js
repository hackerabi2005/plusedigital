// Dentagram — SMS & WhatsApp Messaging Adapter (Coming Soon)
// Ready to wire SMS_API_KEY and WHATSAPP_API_KEY in the next release.

function getMessagingCapabilities(env) {
  const smsReady = Boolean(env && env.SMS_API_KEY);
  const whatsappReady = Boolean(env && env.WHATSAPP_API_KEY);
  return {
    sms: {
      configured: smsReady,
      live: false,
      label: 'Coming Soon',
      note: 'SMS gateway delivery will activate once your SMS API key is configured.'
    },
    whatsapp: {
      configured: whatsappReady,
      live: false,
      label: 'Coming Soon',
      note: 'WhatsApp SMS reminders and notifications are coming soon.'
    }
  };
}

function getLocalDeliveryStatus(channel = 'SMS') {
  const ch = String(channel || 'SMS').toLowerCase();
  if (ch.includes('whatsapp')) return 'WhatsApp Coming Soon (Saved Locally)';
  if (ch.includes('email')) return 'Saved Locally';
  return 'SMS Coming Soon (Saved Locally)';
}

module.exports = {
  getMessagingCapabilities,
  getLocalDeliveryStatus
};

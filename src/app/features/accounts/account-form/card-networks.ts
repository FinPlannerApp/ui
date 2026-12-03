// Visa India: https://www.visa.co.in/pay-with-visa/find-a-card/credit-cards.html
// Mastercard: https://www.mastercard.com/findacard/credit/credit_info.html
// Premium Mastercard: https://www.mastercard.com/global/en/personal/find-a-card/credit-card/the-mastercard-collection.html
// RuPay: https://www.rupay.co.in/PDF/rupay/brand-centre/RuPay-Brand-Guidelines-Dec-20.pdf#page=26
// Amex India: https://www.americanexpress.com/in/credit-cards/all-cards/
// Discover: https://www.discover.com/credit-cards/
// Diners Club: https://www.dinersclubus.com/home/consumer-cards
// JCB: https://www.global.jcb/en/products/cards/index.html
// UnionPay: https://www.unionpayintl.com/cardholderServ/globalCard/en/global_4/10060182?type=1
export const CARD_VARIANTS: Readonly<Record<string, readonly string[]>> = {
  Visa: ['Classic', 'Gold', 'Platinum', 'Signature', 'Infinite'],
  Mastercard: ['Standard', 'Gold', 'Platinum', 'World', 'World Elite', 'World Legend'],
  RuPay: ['Classic', 'Platinum', 'Select'],
  'American Express': ['SmartEarn', 'Membership Rewards', 'Gold', 'Platinum Travel', 'Platinum Reserve', 'Platinum'],
  Discover: ['it Cash Back', 'it Chrome', 'it Miles', 'it Secured', 'it Student Cash Back', 'it Student Chrome'],
  'Diners Club': ['Privilege', 'Black', 'Premier', 'Elite'],
  JCB: ['Standard', 'Gold', 'Gold The Premier', 'Platinum', 'The Class'],
  UnionPay: ['Classic', 'Gold', 'Platinum', 'Diamond'],
  Other: []
};

// Lightweight i18n: a flat key -> string dictionary per locale, no
// external library. Covers primary navigation, page headers, and the
// most visible UI text. Falls back to English for any missing key so
// a partially-translated surface never renders blank/undefined text.

export type Locale = "en" | "hi";

export const locales: Locale[] = ["en", "hi"];

export const localeLabels: Record<Locale, string> = {
  en: "English",
  hi: "हिंदी",
};

// BCP-47 tag used for the Web Speech API voice recognizer.
export const speechLang: Record<Locale, string> = {
  en: "en-IN",
  hi: "hi-IN",
};

// Plain-language instruction appended to AI system prompts so chat
// replies and generated insights come back in the selected language.
export const aiLanguageInstruction: Record<Locale, string> = {
  en: "Respond in English.",
  hi: "Respond in Hindi (Devanagari script), in simple everyday words a shopkeeper would use.",
};

type Dict = Record<string, string>;

const en: Dict = {
  "nav.dashboard": "Dashboard",
  "nav.quickSell": "Quick Sell",
  "nav.stockManager": "Stock manager",
  "nav.udhaarBook": "Udhaar Book",
  "nav.dimaagAi": "Dimaag AI",
  "nav.askKiranaGpt": "Ask KiranaGPT",
  "nav.signOut": "Sign Out",
  "nav.inventory": "Inventory",
  "nav.ledger": "Ledger",
  "nav.insights": "Insights",

  "fab.quickSell": "Quick Sell",
  "fab.scanBill": "Scan Bill",
  "fab.addCustomer": "Add Customer",
  "fab.openActions": "Open actions",

  "topbar.tagline": "India-first retail ops",
  "topbar.language": "Language",

  "dashboard.welcome": "Welcome",
  "dashboard.title": "KiranaGPT Dashboard",
  "dashboard.snapshot": "Today's shop snapshot",
  "dashboard.lowStock": "Low Stock",
  "dashboard.openStockManager": "Open Stock manager",
  "dashboard.totalStockValue": "Total Stock Value",
  "dashboard.inventoryValuation": "Inventory valuation",
  "dashboard.totalCredit": "Total Credit (Udhaar)",
  "dashboard.outstandingAcrossCustomers": "Outstanding across customers",
  "dashboard.activeDebtors": "Active Debtors",
  "dashboard.openUdhaarBook": "Open Udhaar Book",
  "dashboard.topDebtors": "Top Debtors",
  "dashboard.highestOutstanding": "Highest outstanding udhaar",
  "dashboard.viewAll": "View all",
  "dashboard.noDebtorsYet": "No debtors yet.",
  "dashboard.liveFeed": "Live Feed",
  "dashboard.recentActivity": "Recent activity with timestamps",
  "dashboard.noActivityYet": "No recent activity yet.",
  "dashboard.welcomeToKiranaGpt": "Welcome to KiranaGPT",
  "dashboard.emptyShopMessage": "Your shop is empty for now - add your first item or customer to get going.",
  "dashboard.addFirstItem": "Add first item",
  "dashboard.scanSupplierNote": "Scan a supplier note",
  "dashboard.addFirstCustomer": "Add first customer",
  "dashboard.customerFallback": "Customer",

  "inventory.actionCenter": "Action Center",
  "inventory.title": "Inventory",
  "inventory.smartScan": "Smart Scan",
  "inventory.search": "Search inventory...",
  "inventory.lowStockFilter": "Low Stock (< 5)",
  "inventory.priority": "Priority",
  "inventory.noMatching": "No matching inventory items.",
  "inventory.colItem": "Item",
  "inventory.colStock": "Stock",
  "inventory.colUnit": "Unit",
  "inventory.colPrice": "Price",
  "inventory.colAction": "Action",
  "inventory.quickAdd": "Quick Add",

  "ledger.title": "Khatabook Ledger",
  "ledger.description": "Customer balances and WhatsApp reminders.",
  "ledger.search": "Search customers or phone...",
  "ledger.highestDebt": "Highest Debt",
  "ledger.noMatching": "No matching customers.",
  "ledger.colCustomer": "Customer",
  "ledger.colPhone": "Phone",
  "ledger.colTotalDebt": "Total Debt",
  "ledger.colTrust": "Trust",
  "ledger.colLimit": "Limit",
  "ledger.colAction": "Action",
  "ledger.addCredit": "Add Credit",
  "ledger.sendReminder": "Send Reminder",
  "ledger.settleRemind": "Settle & Remind",
  "ledger.missingPhone": "Missing phone",
  "ledger.limitReached": "Limit Reached",

  "insights.title": "AI Insights",
  "insights.description": "Recommendations generated from your inventory + credit ledger.",
  "insights.priorityAlert": "Priority Alert",
  "insights.noAlerts": "No high-priority debt alerts right now.",
  "insights.nudge": "Nudge",
  "insights.missingPhone": "Missing phone",
  "insights.dimaagAi": "Dimaag AI",

  "pagination.prev": "Prev",
  "pagination.next": "Next",

  "landing.signIn": "Sign in",
  "landing.createAccount": "Create account",
  "landing.heroTitle": "The operations app for your kirana store",
  "landing.heroSubtitle":
    "Inventory, point of sale, and customer credit (udhaar) tracking, in one place - with a few AI shortcuts for the parts that usually mean typing things twice.",
  "landing.heroNote":
    "It's not just a chatbot - it's a full shop management app, and the \"GPT\" part is one feature among several: a chat assistant you can ask about your own stock and customers.",
  "landing.getStarted": "Get started free",
  "landing.haveAccount": "I already have an account",
  "landing.builtFor": "Built for Indian kirana stores.",
};

const hi: Dict = {
  "nav.dashboard": "डैशबोर्ड",
  "nav.quickSell": "जल्दी बिक्री",
  "nav.stockManager": "स्टॉक मैनेजर",
  "nav.udhaarBook": "उधार बही",
  "nav.dimaagAi": "दिमाग़ AI",
  "nav.askKiranaGpt": "KiranaGPT से पूछें",
  "nav.signOut": "साइन आउट",
  "nav.inventory": "इन्वेंटरी",
  "nav.ledger": "बही खाता",
  "nav.insights": "इनसाइट्स",

  "fab.quickSell": "जल्दी बिक्री",
  "fab.scanBill": "बिल स्कैन करें",
  "fab.addCustomer": "ग्राहक जोड़ें",
  "fab.openActions": "विकल्प खोलें",

  "topbar.tagline": "भारत-केंद्रित रिटेल संचालन",
  "topbar.language": "भाषा",

  "dashboard.welcome": "स्वागत है",
  "dashboard.title": "KiranaGPT डैशबोर्ड",
  "dashboard.snapshot": "आज की दुकान की झलक",
  "dashboard.lowStock": "कम स्टॉक",
  "dashboard.openStockManager": "स्टॉक मैनेजर खोलें",
  "dashboard.totalStockValue": "कुल स्टॉक मूल्य",
  "dashboard.inventoryValuation": "इन्वेंटरी मूल्यांकन",
  "dashboard.totalCredit": "कुल उधार",
  "dashboard.outstandingAcrossCustomers": "सभी ग्राहकों का बकाया",
  "dashboard.activeDebtors": "सक्रिय देनदार",
  "dashboard.openUdhaarBook": "उधार बही खोलें",
  "dashboard.topDebtors": "सबसे बड़े देनदार",
  "dashboard.highestOutstanding": "सबसे ज़्यादा बकाया उधार",
  "dashboard.viewAll": "सभी देखें",
  "dashboard.noDebtorsYet": "अभी तक कोई देनदार नहीं।",
  "dashboard.liveFeed": "लाइव फ़ीड",
  "dashboard.recentActivity": "समय के साथ हाल की गतिविधि",
  "dashboard.noActivityYet": "अभी तक कोई गतिविधि नहीं।",
  "dashboard.welcomeToKiranaGpt": "KiranaGPT में आपका स्वागत है",
  "dashboard.emptyShopMessage": "आपकी दुकान अभी खाली है - शुरू करने के लिए पहला सामान या ग्राहक जोड़ें।",
  "dashboard.addFirstItem": "पहला सामान जोड़ें",
  "dashboard.scanSupplierNote": "सप्लायर नोट स्कैन करें",
  "dashboard.addFirstCustomer": "पहला ग्राहक जोड़ें",
  "dashboard.customerFallback": "ग्राहक",

  "inventory.actionCenter": "एक्शन सेंटर",
  "inventory.title": "इन्वेंटरी",
  "inventory.smartScan": "स्मार्ट स्कैन",
  "inventory.search": "इन्वेंटरी में खोजें...",
  "inventory.lowStockFilter": "कम स्टॉक (< 5)",
  "inventory.priority": "प्राथमिकता",
  "inventory.noMatching": "कोई मेल खाता सामान नहीं मिला।",
  "inventory.colItem": "सामान",
  "inventory.colStock": "स्टॉक",
  "inventory.colUnit": "इकाई",
  "inventory.colPrice": "क़ीमत",
  "inventory.colAction": "कार्रवाई",
  "inventory.quickAdd": "जल्दी जोड़ें",

  "ledger.title": "खाताबही",
  "ledger.description": "ग्राहकों का बकाया और व्हाट्सएप रिमाइंडर।",
  "ledger.search": "ग्राहक या फ़ोन नंबर खोजें...",
  "ledger.highestDebt": "सबसे ज़्यादा बकाया",
  "ledger.noMatching": "कोई मेल खाता ग्राहक नहीं मिला।",
  "ledger.colCustomer": "ग्राहक",
  "ledger.colPhone": "फ़ोन",
  "ledger.colTotalDebt": "कुल बकाया",
  "ledger.colTrust": "भरोसा",
  "ledger.colLimit": "सीमा",
  "ledger.colAction": "कार्रवाई",
  "ledger.addCredit": "उधार जोड़ें",
  "ledger.sendReminder": "रिमाइंडर भेजें",
  "ledger.settleRemind": "निपटाएं और याद दिलाएं",
  "ledger.missingPhone": "फ़ोन नंबर नहीं",
  "ledger.limitReached": "सीमा पूरी हुई",

  "insights.title": "AI इनसाइट्स",
  "insights.description": "आपकी इन्वेंटरी और उधार बही से बने सुझाव।",
  "insights.priorityAlert": "ज़रूरी चेतावनी",
  "insights.noAlerts": "अभी कोई ज़रूरी बकाया चेतावनी नहीं है।",
  "insights.nudge": "याद दिलाएं",
  "insights.missingPhone": "फ़ोन नंबर नहीं",
  "insights.dimaagAi": "दिमाग़ AI",

  "pagination.prev": "पीछे",
  "pagination.next": "आगे",

  "landing.signIn": "साइन इन",
  "landing.createAccount": "खाता बनाएं",
  "landing.heroTitle": "आपकी किराना दुकान के लिए ऑपरेशन ऐप",
  "landing.heroSubtitle":
    "इन्वेंटरी, बिक्री और ग्राहकों का उधार - सब एक ही जगह, साथ में कुछ AI शॉर्टकट्स जो दोबारा टाइप करने की ज़रूरत को कम करते हैं।",
  "landing.heroNote":
    "यह सिर्फ़ एक चैटबॉट नहीं है - यह एक पूरा दुकान प्रबंधन ऐप है, और \"GPT\" उसकी कई सुविधाओं में से एक है: एक चैट असिस्टेंट जिससे आप अपने स्टॉक और ग्राहकों के बारे में पूछ सकते हैं।",
  "landing.getStarted": "मुफ़्त में शुरू करें",
  "landing.haveAccount": "मेरे पास पहले से खाता है",
  "landing.builtFor": "भारतीय किराना दुकानों के लिए बनाया गया।",
};

export const dictionaries: Record<Locale, Dict> = { en, hi };

export function translate(locale: Locale, key: string): string {
  return dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key;
}

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "hi";
}

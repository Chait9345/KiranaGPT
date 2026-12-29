// Answers that are put together here instead of by the AI, so no number can
// change on the way. In the language of the question, also Hindi in English letters.

import { fill } from "./i18n/fill.ts";
import type { QuestionLanguage } from "./question-language.ts";

const WORDS = {
  planAsk: ["How much money do you want to spend? For example ₹5,000.", "कितने पैसे का माल मँगाना है? जैसे ₹5,000।", "Kitne paise ka maal mangwana hai? Jaise ₹5,000."],
  plan: ["For {limit}, this comes to {spent}. Look at it, change it, then approve it. Nothing is ordered.", "{limit} तक में यह {spent} का होता है। देखें, बदलें, फिर पक्का करें। कोई ऑर्डर नहीं होता।", "{limit} tak mein yeh {spent} ka hota hai. Dekhein, badlein, phir pakka karein. Koi order nahi hota."],
  planNone: ["Nothing fits this money, or buying prices and sales are missing. Open the list to see why.", "इतने पैसों में कुछ नहीं आता, या ख़रीद के दाम और बिक्री का रिकॉर्ड नहीं है। कारण देखने के लिए सूची खोलें।", "Itne paison mein kuch nahi aata, ya kharid ke daam aur bikri ka record nahi hai. Wajah dekhne ke liye list kholein."],
  lasts: ["{name}: {left} left. That is about {range}, from {days} {days|day|days} of sales.", "{name}: {left} बचा है। {days} दिन की बिक्री के हिसाब से लगभग {range} चलेगा।", "{name}: {left} bacha hai. {days} din ki bikri ke hisaab se lagbhag {range} chalega."],
  lastsOwner: ["{name}: {left} left. That is about {range}, from the amount you typed in, not from sales.", "{name}: {left} बचा है। आपके बताए अंदाज़े से लगभग {range} चलेगा, बिक्री से नहीं।", "{name}: {left} bacha hai. Aapke bataye andaaze se lagbhag {range} chalega, bikri se nahi."],
  need: ["For {n} {n|day|days} you will probably need about {need}, between {low} and {high}.", "{n} दिन के लिए लगभग {need} चाहिए होगा, {low} से {high} के बीच।", "{n} din ke liye lagbhag {need} chahiye hoga, {low} se {high} ke beech."],
  tooFew: ["{name}: {left} left. There {days|is|are} only {days} {days|day|days} of sales, too few to say how long it lasts. You can type in what usually sells in a day.", "{name}: {left} बचा है। सिर्फ़ {days} दिन की बिक्री है, इससे नहीं बता सकते कि कितने दिन चलेगा। आप लिख सकते हैं कि दिन में कितना बिकता है।", "{name}: {left} bacha hai. Sirf {days} din ki bikri hai, isse nahi bata sakte ki kitne din chalega. Aap likh sakte hain ki din mein kitna bikta hai."],
  runsOut: ["These may run out first:", "ये सबसे पहले ख़त्म हो सकते हैं:", "Yeh sabse pehle khatam ho sakte hain:"],
  runsOutNone: ["Nothing looks like running out soon. For {n} {n|item|items} there are too few sales to say.", "जल्दी ख़त्म होता कुछ नहीं दिख रहा। {n} सामान की बिक्री बहुत कम है, {n|उसका|उनका} कहा नहीं जा सकता।", "Jaldi khatam hota kuch nahi dikh raha. {n} saamaan ki bikri bahut kam hai, {n|uska|unka} kaha nahi ja sakta."],
  profit: ["Gross profit {when}: {gross}. Sales {sales}, and the goods cost {cost}.", "{when} का कुल मुनाफ़ा: {gross}। बिक्री {sales}, और सामान की लागत {cost}।", "{when} ka kul munafa: {gross}. Bikri {sales}, aur saamaan ki laagat {cost}."],
  profitPart: ["This counts only {known} of the sales. For the other {unknown} the cost is not known.", "यह सिर्फ़ {known} की बिक्री का है। बाकी {unknown} की लागत पता नहीं है।", "Yeh sirf {known} ki bikri ka hai. Baaki {unknown} ki laagat pata nahi hai."],
  profitUnknown: ["Sales {when}: {sales}. The profit is not known, because what these goods cost was never typed in. You can add it under Profit and money.", "{when} की बिक्री: {sales}। मुनाफ़ा पता नहीं, क्योंकि इस सामान की लागत नहीं लिखी गई। मुनाफ़ा और पैसा में लिख सकते हैं।", "{when} ki bikri: {sales}. Munafa pata nahi, kyunki is saamaan ki laagat nahi likhi gayi. Munafa aur paisa mein likh sakte hain."],
  profitNote: ["Rent, wages and electricity are not in it.", "किराया, मज़दूरी और बिजली इसमें नहीं हैं।", "Kiraya, mazdoori aur bijli ismein nahi hain."],
  noSales: ["No sales {when}.", "{when} कोई बिक्री नहीं हुई।", "{when} koi bikri nahi hui."],
  today: ["today", "आज", "aaj"], yesterday: ["yesterday", "कल", "kal"], week: ["in the last 7 days", "पिछले 7 दिन", "pichhle 7 din"], month: ["in the last 30 days", "पिछले 30 दिन", "pichhle 30 din"],
  balance: ["{name} owes {balance}. The limit is {limit}.", "{name} पर {balance} बाकी है। सीमा {limit} है।", "{name} par {balance} baaki hai. Limit {limit} hai."],
  balanceSeveral: ["More than one customer fits: {list}. Which one?", "यह नाम एक से ज़्यादा ग्राहकों का है: {list}। कौन से?", "Yeh naam ek se zyada graahakon ka hai: {list}. Kaun se?"],
  noCustomer: ["No customer called {name}.", "{name} नाम का कोई ग्राहक नहीं है।", "{name} naam ka koi graahak nahi hai."],
  money: ["In stock: {stock}, at what it cost. With customers on udhaar: {udhaar}. Of the stock, {slow} has had no sale for {days} {days|day|days} or more.", "स्टॉक में: {stock}, लागत के दाम पर। ग्राहकों पर उधार: {udhaar}। स्टॉक में से {slow} का माल {days} दिन या ज़्यादा से नहीं बिका।", "Stock mein: {stock}, laagat ke daam par. Graahakon par udhaar: {udhaar}. Stock mein se {slow} ka maal {days} din ya zyada se nahi bika."],
  moneyUnknown: ["{n} {n|item is|items are} not counted, because {n|its|their} cost is not known.", "{n} सामान इसमें {n|नहीं गिना गया|नहीं गिने गए}, क्योंकि {n|उसकी|उनकी} लागत पता नहीं।", "{n} saamaan ismein {n|nahi gina gaya|nahi gine gaye}, kyunki {n|uski|unki} laagat pata nahi."],
  slow: ["No sale for {days} {days|day|days} or more:", "{days} दिन या ज़्यादा से नहीं बिका:", "{days} din ya zyada se nahi bika:"],
  slowNone: ["Nothing is standing still. New and seasonal goods are not counted.", "कुछ भी रुका हुआ नहीं है। नया और मौसमी सामान नहीं गिना गया।", "Kuch bhi ruka hua nahi hai. Naya aur mausami saamaan nahi gina gaya."],
  expiry: ["Goods past their date or close to it:", "जिनकी तारीख़ निकल गई या पास है:", "Jinki tareekh nikal gayi ya paas hai:"],
  expiryNone: ["No goods with a date in the next {days} {days|day|days}. Items without a date are not checked.", "अगले {days} दिन में किसी की तारीख़ नहीं है। बिना तारीख़ वाला सामान नहीं जाँचा जाता।", "Agle {days} din mein kisi ki tareekh nahi hai. Bina tareekh wala saamaan nahi jaancha jaata."],
  margin: ["{name}: you sell it for {price}, it costs {cost}. That is {each} on each, {percent}%.", "{name}: आप {price} में बेचते हैं, लागत {cost} है। हर एक पर {each}, यानी {percent}%।", "{name}: aap {price} mein bechte hain, laagat {cost} hai. Har ek par {each}, yaani {percent}%."],
  marginUnknown: ["{name}: you sell it for {price}. What it costs is not known, so the margin is not known.", "{name}: आप {price} में बेचते हैं। लागत पता नहीं है, इसलिए मुनाफ़ा भी पता नहीं।", "{name}: aap {price} mein bechte hain. Laagat pata nahi hai, isliye munafa bhi pata nahi."],
  marginsLow: ["These earn little or nothing:", "इन पर मुनाफ़ा कम है या नहीं है:", "In par munafa kam hai ya nahi hai:"],
  marginsFine: ["No item with a known cost is sold too cheaply. For {n} {n|item|items} the cost is not known.", "जिनकी लागत पता है, उनमें से कोई बहुत सस्ता नहीं बिक रहा। {n} सामान की लागत पता नहीं।", "Jinki laagat pata hai, unmein se koi bahut sasta nahi bik raha. {n} saamaan ki laagat pata nahi."],
  whatIf: ["Only a what-if, nothing was changed. {name} at price {price} and cost {cost}: {each} on each, {percent}%. Now it is {nowEach}, {nowPercent}%.", "यह सिर्फ़ हिसाब है, कुछ बदला नहीं गया। {name}, दाम {price} और लागत {cost}: हर एक पर {each}, {percent}%। अभी {nowEach}, {nowPercent}% है।", "Yeh sirf hisaab hai, kuch badla nahi gaya. {name}, daam {price} aur laagat {cost}: har ek par {each}, {percent}%. Abhi {nowEach}, {nowPercent}% hai."],
  whatIfUnclear: ["Say the item and the new price or cost, like: if oil costs ₹5 more.", "सामान और नया दाम या लागत बताएँ, जैसे: अगर तेल ₹5 महँगा हो जाए।", "Saamaan aur naya daam ya laagat batayein, jaise: agar tel ₹5 mehnga ho jaye."],
  stock: ["{name}: {left} left, {price} each.", "{name}: {left} बचा है, दाम {price}।", "{name}: {left} bacha hai, daam {price}."],
  whichItem: ["More than one item fits: {list}. Which one?", "एक से ज़्यादा सामान मिले: {list}। कौन सा?", "Ek se zyada saamaan mile: {list}. Kaun sa?"],
  noItem: ["No item called {name}.", "{name} नाम का कोई सामान नहीं है।", "{name} naam ka koi saamaan nahi hai."],
  sayItem: ["Which item do you mean?", "कौन सा सामान?", "Kaun sa saamaan?"],
  add: ["Open {name} and save the new count there. Nothing has changed yet.", "{name} खोलें और नई गिनती वहाँ सेव करें। अभी कुछ नहीं बदला।", "{name} kholein aur nayi ginti wahan save karein. Abhi kuch nahi badla."],
  sale: ["Check this bill. Nothing is saved until you press the button.", "यह बिल देख लें। बटन दबाने से पहले कुछ सेव नहीं होगा।", "Yeh bill dekh lein. Button dabane se pehle kuch save nahi hoga."],
  payment: ["Check this payment. Nothing is saved until you press the button.", "यह भुगतान देख लें। बटन दबाने से पहले कुछ सेव नहीं होगा।", "Yeh payment dekh lein. Button dabane se pehle kuch save nahi hoga."],
  unclear: ["Some of it is not clear yet. Choose or type it below.", "कुछ बातें अभी साफ़ नहीं हैं। नीचे चुनें या लिखें।", "Kuch baatein abhi saaf nahi hain. Neeche chunein ya likhein."],
  sayMore: ["I need a bit more: which item and how much, or which customer and how much money.", "थोड़ा और बताएँ: कौन सा सामान और कितना, या किस ग्राहक ने कितने पैसे दिए।", "Thoda aur batayein: kaun sa saamaan aur kitna, ya kis graahak ne kitne paise diye."],
  noChange: ["I did not get what to change, so nothing changed. Say the item too, or change it on the card.", "समझ नहीं आया कि क्या बदलना है, इसलिए कुछ नहीं बदला। सामान का नाम भी बताएँ, या कार्ड पर बदलें।", "Samajh nahi aaya ki kya badalna hai, isliye kuch nahi badla. Saamaan ka naam bhi batayein, ya card par badlein."],
  partly: ["I did not get all of it. Look closely before you save.", "सब समझ नहीं आया। सेव करने से पहले ध्यान से देखें।", "Sab samajh nahi aaya. Save karne se pehle dhyaan se dekhein."],
  nothingOpen: ["There is no open bill to change. A saved bill can be cancelled under Bills.", "बदलने के लिए कोई खुला बिल नहीं है। सेव हो चुका बिल, बिल वाली सूची में रद्द हो सकता है।", "Badalne ke liye koi khula bill nahi hai. Save ho chuka bill, Bills mein radd ho sakta hai."],
  unsupported: ["I can't do that here. I can prepare a bill or a payment, make a buying list, and answer questions about your own shop.", "यह यहाँ नहीं हो सकता। मैं बिल या भुगतान तैयार कर सकता हूँ, ख़रीद की सूची बना सकता हूँ, और आपकी अपनी दुकान के सवालों के जवाब दे सकता हूँ।", "Yeh yahan nahi ho sakta. Main bill ya payment taiyaar kar sakta hoon, kharid ki list bana sakta hoon, aur aapki apni dukaan ke sawaalon ke jawaab de sakta hoon."],
  days: ["{n} {n|day|days}", "{n} दिन", "{n} din"], daysRange: ["{from} to {to} days", "{from} से {to} दिन", "{from} se {to} din"], daysMore: ["{n} {n|day|days} or more", "{n} दिन या ज़्यादा", "{n} din ya zyada"],
  expired: ["expired {n} {n|day|days} ago", "{n} दिन पहले एक्सपायर", "{n} din pehle expire"], expires: ["expires in {n} {n|day|days}", "{n} दिन में एक्सपायर", "{n} din mein expire"], best: ["best before {date}", "बेस्ट बिफ़ोर {date}", "best before {date}"],
  notKnown: ["cost not known", "लागत पता नहीं", "laagat pata nahi"], loss: ["loses {each}", "{each} का नुकसान", "{each} ka nuksaan"],
} satisfies Record<string, [string, string, string]>;

export type AgentWord = keyof typeof WORDS;
export type Say = (key: AgentWord, values?: Record<string, string | number>) => string;

export const sayIn = (language: QuestionLanguage): Say => (key, values = {}) =>
  fill(WORDS[key][{ english: 0, hindi: 1, hinglish: 2 }[language]], values, () => "");
export const agentWords = WORDS;

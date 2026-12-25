// The same thing under its other names, so चावल, chawal and rice all find Rice.
// Only everyday items whose names cannot be confused with something else.

const GROUPS = `
sugar chini cheeni shakkar चीनी शक्कर
rice chawal chaval चावल
atta aata aatta आटा आटे wheat
maida मैदा
besan बेसन
suji sooji rava semolina सूजी रवा
dal daal lentil lentils दाल
toor tur arhar tuvar तूर अरहर
moong mung मूंग मूँग
chana chickpea chickpeas चना चने
urad उड़द उडद
masoor मसूर
rajma राजमा
salt namak नमक
oil tel तेल
mustard sarson सरसों
ghee घी
milk doodh dudh दूध
curd dahi दही
paneer पनीर
butter makhan makkhan मक्खन
tea chai chay चाय
coffee kofi कॉफी
soap sabun saabun साबुन
biscuit biscuits biskut बिस्कुट बिस्किट
egg eggs anda ande अंडा अंडे अण्डा
potato potatoes aloo alu आलू
onion onions pyaz pyaaz pyaj kanda प्याज
tomato tomatoes tamatar टमाटर
garlic lahsun लहसुन
ginger adrak अदरक
chilli chillies chili chilly mirch mirchi मिर्च मिर्ची
lemon nimbu नींबू
coriander dhaniya dhania धनिया
turmeric haldi हल्दी
cumin jeera zeera जीरा
clove cloves laung लौंग
cardamom elaichi इलायची
hing asafoetida हींग
masala मसाला
jaggery gud gur गुड
peanut peanuts groundnut moongfali मूंगफली
poha पोहा
noodles maggi नूडल्स मैगी
namkeen नमकीन
chips चिप्स
bread ब्रेड
water pani paani पानी
matchbox matches machis maachis माचिस
candle candles mombatti मोमबत्ती
agarbatti incense अगरबत्ती
toothpaste टूथपेस्ट
toothbrush टूथब्रश
shampoo शैंपू शैम्पू
broom jhadu झाडू
`.trim().split("\n").map((line) => line.split(" "));

/** ज़ and ज, ड़ and ड: typed and spoken text often leaves the dot out. */
const plain = (word: string) => word.normalize("NFKC").toLowerCase().replace(/\u093C/g, "");
const groupOf = new Map(GROUPS.flatMap((words) => words.map((word) => [plain(word), words] as const)));

/** One name for all of them: "chawal" and "चावल" are both "rice". Other words stay as they are. */
export function commonName(word: string): string {
  const bare = plain(word);
  return groupOf.get(bare)?.[0] ?? bare;
}

/** The other names of a word someone typed: "rice" gives chawal, चावल and so on. */
export function otherNames(search: string): string[] {
  const typed = plain(search.trim());
  return (groupOf.get(typed) ?? []).filter((word) => word !== search.trim().toLowerCase());
}

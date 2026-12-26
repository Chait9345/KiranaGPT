/** Every browser on an iPhone or iPad runs on Apple's engine. A new iPad calls itself a Mac, but it has a touch screen. */
export const onIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

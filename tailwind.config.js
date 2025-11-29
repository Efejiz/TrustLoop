/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#0b0e11",        // Binance Siyahı (Background)
        card: "#181a20",      // Binance Kart Rengi
        primary: "#F6465D",   // Binance/Borsa Kırmızısı (Sell/Bear Rengi)
        primaryHover: "#D9304E",
        textMain: "#EAECEF",  // Ana Metin
        textMuted: "#848E9C", // Pasif Metin
        border: "#2B3139",    // Çizgiler
        green: "#0ECB81",     // Borsa Yeşili
      },
      fontFamily: {
        sans: ['IBM Plex Sans', 'sans-serif'], // Font Ayarı
      }
    },
  },
  plugins: [],
}
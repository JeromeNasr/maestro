/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    // in em, so that the layout for narrow screens also comes when the browser is set to large text (at the usual 16 px: 640, 768, 1024, 1280 px)
    screens: { sm: '40em', md: '48em', lg: '64em', xl: '80em' },
    extend: {
      colors: {
        // "ink" is the velvet of the hall, "ivory" the programme paper, "gold" the brass
        ink: { 950: '#3a0a1e', 900: '#2b0615', 800: '#47102a', 700: '#571834', 600: '#6e2746' },
        ivory: { DEFAULT: '#fff1ec', dim: '#e9c6c6', mute: '#cb9ba6' },
        gold: { DEFAULT: '#ffc83d', soft: '#ffdb7d', deep: '#e0a21c' },
        bronze: { DEFAULT: '#ff8a6b', deep: '#a8432c', soft: '#ffb8a3' },
        strings: '#ff9a4d', woodwinds: '#7cc6e8', brass: '#ffc83d', percussion: '#f7a8c9',
      },
      fontFamily: {
        display: ['Anybody', '"Arial Narrow"', 'Arial', 'sans-serif'],
        sans: ['"Familjen Grotesk"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
      },
      keyframes: { pulseRing: { '0%': { transform: 'scale(1)', opacity: '.8' }, '100%': { transform: 'scale(1.9)', opacity: '0' } } },
      animation: { pulseRing: 'pulseRing .7s cubic-bezier(.22,1,.36,1) both' },
    },
  },
  plugins: [],
}

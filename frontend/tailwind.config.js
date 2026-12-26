/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#1F2A5C',
          dark: '#161E42',
          light: '#2D3C7C',
          50: '#EEF1F8',
        },
        amberbrand: {
          DEFAULT: '#F2B632',
          dark: '#D99E1E',
          light: '#FDF3D7',
        },
        surface: '#F4F6FB',
      },
      fontFamily: {
        sans: ['Lexend', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

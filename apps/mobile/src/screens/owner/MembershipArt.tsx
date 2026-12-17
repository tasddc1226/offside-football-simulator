import Svg, { Path, G, Defs, Stop, Circle, LinearGradient, Use } from 'react-native-svg';
export function ClubEmblem() {
  return (
    <Svg width={118} height={100} viewBox="0 0 150 126">
      <Defs>
        <LinearGradient id="gold" x2="0.45" y2="1">
          <Stop stopColor="#fff3ae" />
          <Stop offset="0.4" stopColor="#ffcb50" />
          <Stop offset="0.7" stopColor="#e79723" />
          <Stop offset="1" stopColor="#ffe795" />
        </LinearGradient>
        <G id="leaf" fill="url(#gold)">
          <Path d="M72 110Q20 96 30 49Q22 90 72 110M32 73Q18 66 24 49Q32 57 32 73M38 86Q22 84 19 69Q33 74 38 86M49 98Q32 99 26 86Q41 87 49 98M67 106Q49 114 39 101Q53 100 67 106M33 70Q30 56 40 50Q40 63 33 70M39 85Q33 71 43 65Q45 76 39 85M49 96Q40 85 47 76Q54 85 49 96M65 105Q52 101 54 89Q65 95 65 105" />
        </G>
      </Defs>
      <G fill="none" stroke="#b2f2b6" opacity="0.22" transform="rotate(26 76 63)">
        <Circle cx="76" cy="63" r="53" />
        <Path d="M76 -35V160M-10 -9H162V135H-10Z" />
      </G>
      <Use href="#leaf" />
      <Use href="#leaf" transform="translate(150) scale(-1 1)" />
      <Path
        fill="#0b372b"
        stroke="url(#gold)"
        strokeWidth="4"
        d="M75 30L106 39V61Q106 82 75 97Q44 82 44 61V39Z"
      />
      <Path fill="url(#gold)" d="M75 36L101 43V61Q101 79 75 91Q49 79 49 61V43Z" />
      <G fill="#194532">
        <Circle cx="75" cy="61" r="18" />
        <Path
          fill="#ffdf80"
          d="M75 45L85 49L80 56L70 56L65 49ZM64 50L69 57L66 66L59 65Q57 57 64 50M86 50L81 57L84 66L91 65Q93 57 86 50M60 67H67L74 72V77Q64 76 60 67M90 67H83L76 72V77Q86 76 90 67"
        />
      </G>
      <G fill="#ffe192">
        <Path
          transform="translate(56 24) scale(1)"
          d="M0 -6L1.6 -2L6 -2L2.5 1L4 5L0 2.5L-4 5L-2.5 1L-6 -2L-1.6 -2Z"
        />
        <Path
          transform="translate(75 19) scale(1.5)"
          d="M0 -6L1.6 -2L6 -2L2.5 1L4 5L0 2.5L-4 5L-2.5 1L-6 -2L-1.6 -2Z"
        />
        <Path
          transform="translate(94 24) scale(1)"
          d="M0 -6L1.6 -2L6 -2L2.5 1L4 5L0 2.5L-4 5L-2.5 1L-6 -2L-1.6 -2Z"
        />
        <Path d="M116 20L118 27L125 29L118 31L116 38L114 31L107 29L114 27ZM31 33L33 38L37 39L33 40L31 45L30 40L25 39L30 38Z" />
      </G>
    </Svg>
  );
}
export function DailyGift() {
  return (
    <Svg width={48} height={48} viewBox="0 0 60 60">
      <Defs>
        <LinearGradient id="gold" x2="0.45" y2="1">
          <Stop stopColor="#fff3ae" />
          <Stop offset="0.4" stopColor="#ffcb50" />
          <Stop offset="0.7" stopColor="#e79723" />
          <Stop offset="1" stopColor="#ffe795" />
        </LinearGradient>
      </Defs>
      <G transform="rotate(10 30 30)">
        <Path
          fill="none"
          stroke="#ffcd58"
          strokeWidth="5"
          d="M30 22Q9 17 16 9Q24 4 30 22Q36 4 44 9Q51 17 30 22"
        />
        <Path fill="url(#gold)" d="M8 24H52V50L30 56L8 50Z" />
        <Path fill="#b56012" d="M30 29L52 24V50L30 56Z" />
        <Path fill="#ffde76" d="M5 18L30 23L55 18V29L30 34L5 29Z" />
        <Path fill="#db8d19" d="M30 23L55 18V29L30 34Z" />
        <Path fill="#fff3b3" d="M15 20L23 22V54L15 52ZM37 22L44 20V52L37 54Z" />
      </G>
    </Svg>
  );
}
export function BoostTicket() {
  return (
    <Svg width={48} height={48} viewBox="0 0 60 60">
      <Defs>
        <LinearGradient id="mint" x2="0.8" y2="1">
          <Stop stopColor="#adffe4" />
          <Stop offset="1" stopColor="#1ebe8e" />
        </LinearGradient>
      </Defs>
      <G transform="rotate(-24 30 30)">
        <Path fill="#16835e" d="M5 20H55V53H5Z" />
        <Path fill="url(#mint)" stroke="#baffdf" d="M5 16H55V28Q47 32 55 36V48H5V36Q13 32 5 28Z" />
        <Path stroke="#147658" strokeDasharray="3 2" d="M43 16V48" />
        <Path fill="#0a5744" d="M29 19L16 34H24L21 45L36 29H27Z" />
      </G>
      <Path fill="#e6fff4" d="M45 0L47 6L53 8L47 10L45 16L43 10L37 8L43 6Z" />
    </Svg>
  );
}
export function GiftIcon({ color }: { color: string }) {
  return (
    <Svg
      width={21}
      height={21}
      viewBox="0 0 24 24"
      stroke={color}
      strokeWidth={1.65}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Path d="M2 8H22V12H2ZM4 12V21H20V12M12 8V21M12 8C-3 8 8 -6 12 8C16 -6 27 8 12 8" />
    </Svg>
  );
}
export function FastIcon({ color }: { color: string }) {
  return (
    <Svg
      width={21}
      height={21}
      viewBox="0 0 24 24"
      stroke={color}
      strokeWidth={1.65}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Path d="M3 5L12 12L3 19ZM13 5L22 12L13 19Z" />
    </Svg>
  );
}

import {validCode} from './model.mjs';
export function printFace(code) {
  if (!validCode(code)) throw Error('Station number required');
  const ticks=Array.from({length:72},(_,i)=>'<path transform="rotate('+i*5+')" d="M0 -75V-'+(i%6===0?64:i%3===0?68:72)+'" stroke-width="'+(i%6===0?1.5:.5)+'"/>').join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">
  <title>Tide Dial · station ${code} · A4, print at 100%</title>
  <g font-family="sans-serif" text-anchor="middle" fill="#153946" font-size="4">
    <text x="105" y="15">TIDE DIAL   /   STATION ${code}   /   PRINT AT 100%</text>
    <g transform="translate(105 102)">
      <circle r="78" fill="none" stroke="black" stroke-width=".28"/>
      <circle r="62" stroke="#96673a" fill="none" stroke-width=".5"/>
      <g fill="none" stroke="currentColor">${ticks}</g>
      <g font-family="serif" font-size="10" font-weight="bold">
        <text y="-46">HIGH</text><text y="53">LOW</text>
        <text x="-41" y="2" font-size="6">RISING</text><text x="41" y="2" font-size="6">FALLING</text>
      </g>
      <text y="-26">STATION ${code}</text>
      <text y="23" font-size="3.2">PREDICTED PHASE</text><text y="29" font-size="3.2">NEVER FOR NAVIGATION</text>
      <text y="35" font-size="3">CHECK PLAN EXPIRY</text>
      <path d="M-4 0H4M0 -4V4" stroke="#153946" fill="none" stroke-width=".25"/>
    </g>
    <text x="105" y="192">Paper hand · align pivot marks</text>
    <path d="M61 198 H78 L149 203 78 208 H61 Z" fill="#cc4825" stroke="#4b241b" stroke-width=".2"/>
    <path d="M73 203h6m-3 -3v6" stroke="white" stroke-width=".5"/>
    <path d="M80 226V220M80 223H130M130 226V220" stroke="#153946" stroke-width=".35"/>
    <text x="105" y="234">Check this bar measures 50 mm.</text>
    <text x="105" y="248">Fit a paper fastener or centre the axle on the cross.</text>
    <text x="105" y="255">Point to HIGH at zero. The hand moves clockwise.</text>
    <text x="105" y="262">Mark the plan end here ____________________ UTC</text>
    <text x="105" y="276">coolcode.ca/tidedial/   ·   By Jeffrey Dyer</text>
  </g>
</svg>`;
}

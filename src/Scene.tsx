export default function Scene() {
  return (
    <svg
      className="scene"
      viewBox="0 0 500 440"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#d7e9dc" />
          <stop offset=".65" stopColor="#ffdfac" />
        </linearGradient>
        <g id="pine">
          <path d="M0 0L-6 20L-3 19L-10 34L-5 32L-14 49L-7 47L-17 65L-2 63V74H2V63L17 65L7 47L14 49L5 32L10 34L3 19L6 20Z" />
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0H500V440H0Z" />
      <circle cx="333" cy="145" r="63" fill="#f6ab62" />
      <g stroke="#366258" strokeWidth="2" fill="none">
        <path d="M165 94q8 0 12 6q4-7 12-8M202 72q6 0 9 5q3-6 10-6M222 103q5 0 8 4q2-5 8-5" />
      </g>
      <path
        fill="#98b7a2"
        d="M0 150L60 177L146 133L235 195L277 174L314 190L434 109L500 156V440H0"
      />
      <path fill="#63988a" d="M0 125Q120 169 170 212T325 220L500 150V440H0" />
      <path fill="#347869" d="M0 256Q137 207 225 244T500 186V440H0" />
      {Array.from({ length: 55 }, (_, i) => (
        <use
          key={i}
          href="#pine"
          fill="#205d50"
          transform={`translate(${i * 10} ${265 - 65 * Math.cos(i / 9) - (i % 5) * 5}) scale(${0.4 + (i % 4) * 0.12})`}
        />
      ))}
      <path fill="#205d50" d="M0 220Q150 365 306 290T500 220V440H0" />
      <path fill="#93b977" d="M0 302Q105 343 273 294Q348 260 500 311V440H0" />
      <path
        fill="#f7d9a1"
        d="M321 283C190 323 489 321 304 372Q221 393 209 440H94Q118 392 267 361C467 319 163 324 321 283"
      />
      <path
        fill="#123f37"
        d="M0 297Q115 337 183 374Q94 393 75 440H0M500 326Q383 371 280 440H500"
      />
      {[
        [-2, 101, 3.8],
        [55, 175, 2.6],
        [93, 237, 1.7],
        [457, 212, 2.5],
        [498, 135, 3.5],
        [411, 280, 1.5],
      ].map(([x, y, s]) => (
        <use
          key={x}
          href="#pine"
          fill="#123f37"
          transform={`translate(${x} ${y}) scale(${s})`}
        />
      ))}
    </svg>
  );
}

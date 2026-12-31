import type { period } from "./period";

type Summary = ReturnType<typeof period>;

const cloud = (
  <>
    <path
      d="M17 44a12 12 0 0 1 0-24 18 18 0 0 1 35-1 13 13 0 0 1 2 25Z"
      fill="#849eb9"
    />
    <path
      d="M12 43a10 10 0 1 1 9-18 14 14 0 0 1 26 1 9 9 0 1 1 4 17Z"
      fill="white"
    />
  </>
);

const marks = {
  雨: (
    <path
      d="M-5 -5l-4 10M2 -5l-4 10M9 -5L5 5"
      stroke="#2176c5"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
  ),
  雪: (
    <path
      d="M0 -8V8M-7 -4L7 4M7 -4L-7 4M-3 -6L0 -4L3 -6M-3 6L0 4L3 6"
      stroke="#247fac"
      strokeWidth="2.4"
      strokeLinecap="round"
      fill="none"
    />
  ),
  雷雨: (
    <path
      d="M-2 -11H8L2 -2H8L-7 10L-3 1H-9Z"
      fill="#ffbc22"
      stroke="#a96200"
      strokeLinejoin="round"
      strokeWidth="1.4"
    />
  ),
};

function shape(kind: string) {
  if (kind === "晴れ")
    return (
      <>
        <circle cx="36" cy="30" r="21" fill="#ffb638" />
        <circle
          cx="36"
          cy="30"
          r="26"
          stroke="#ffc659"
          strokeWidth="2"
          fill="none"
        />
      </>
    );
  if (kind === "霧")
    return (
      <>
        {cloud}
        <path
          d="M15 32H57M21 39H51"
          stroke="#73899f"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </>
    );
  return cloud;
}

function layer(kind: string, x: number, y: number, scale: number) {
  return (
    <g data-sky={kind} transform={`translate(${x} ${y}) scale(${scale})`}>
      {shape(kind)}
    </g>
  );
}

function symbols({ base, phenomena, pair }: Summary) {
  if (pair) {
    const { first, second, later } = pair;
    if (later)
      return (
        <>
          {layer(first, -2, 2, 0.56)}
          <path
            d="M39 6Q54 6 54 22m-7-7 7 7 7-7"
            fill="none"
            stroke="#25547c"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {layer(second, 28, second === "晴れ" ? 25 : 31, 0.64)}
        </>
      );
    return (
      <>
        {layer(second, 25, 1, 0.65)}
        {layer(first, -3, 15, 0.81)}
      </>
    );
  }
  if (!phenomena.length) return base ? shape(base) : null;
  return (
    <>
      {base === "晴れ" ? (
        <>
          {layer(base, 28, 0, 0.59)}
          {layer("曇り", 0, 10, 0.82)}
        </>
      ) : (
        shape(base ?? "曇り")
      )}
      {phenomena.map((kind, i) => {
        const x = 36 + (i - (phenomena.length - 1) / 2) * 22;
        return (
          <g key={kind} data-weather={kind} transform={`translate(${x} 51)`}>
            {base && kind === "雨" && phenomena.length === 1 ? (
              <path d="M0 -10Q-12 3 0 8Q12 3 0 -10Z" fill="#2176c5" />
            ) : (
              marks[kind]
            )}
          </g>
        );
      })}
    </>
  );
}

export function WeatherIcon({ summary }: { summary: Summary }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 72 62">
      {symbols(summary)}
    </svg>
  );
}

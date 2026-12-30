import { Box } from "@mui/material";

export function PortalGlobe() {
  return (
    <Box
      component="svg"
      viewBox="0 0 400 260"
      aria-hidden="true"
      sx={{
        position: "absolute",
        width: "105%",
        bottom: -2,
        left: 0,
        display: { xs: "none", md: "block" },
      }}
    >
      <defs>
        <radialGradient id="sea" cx=".4" cy="0" r="1">
          <stop stopColor="#2296bd" stopOpacity=".48" />
          <stop offset=".68" stopColor="#112d4b" stopOpacity=".1" />
        </radialGradient>
      </defs>
      <g transform="translate(260 290) rotate(-19)">
        <circle r="200" fill="url(#sea)" stroke="#79cadc" strokeWidth="1.3" />
        <g stroke="#91daee" opacity=".3" fill="none">
          {[48, 103, 150, 185].map((rx) => (
            <ellipse key={rx} rx={rx} ry={200} />
          ))}
          {[-173, -139, -93, -40, 14, 70].map((y) => (
            <ellipse
              key={y}
              cy={y}
              rx={Math.sqrt(40000 - y * y)}
              ry={Math.sqrt(40000 - y * y) * 0.1}
            />
          ))}
        </g>
        <g stroke="#9ae1ef" fill="none">
          <ellipse rx="308" ry="113" transform="rotate(-11)" opacity=".68" />
          <ellipse rx="294" ry="125" transform="rotate(28)" opacity=".47" />
        </g>
      </g>
      <path
        d="M-30 230 Q107 -47 410 141"
        stroke="#a1d5e6"
        strokeWidth="1.2"
        fill="none"
      />
      <circle cx="190" cy="65.6" r="13" fill="#C1F06D" opacity=".17" />
      <circle
        cx="190"
        cy="65.6"
        r="5.2"
        fill="#B2DF55"
        stroke="#fff"
        strokeWidth="1.5"
      />
      <g fill="#fff">
        {[
          [51, 41],
          [113, 62],
          [310, 32],
          [223, 13],
          [46, 175],
          [153, 19],
          [367, 62],
        ].map(([cx, cy]) => (
          <circle key={cx} cx={cx} cy={cy} r="1.5" opacity=".66" />
        ))}
      </g>
    </Box>
  );
}

import { Box, Stack, Typography } from "@mui/material";
import logoCorporativo from "../../assets/logo-cls.png";

export function PortalBrand() {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      sx={{ alignItems: "center", mb: { xs: 3, md: 5 } }}
    >
      <Box
        sx={{
          display: "grid",
          placeItems: "center",
          width: 44,
          height: 44,
          color: "white",
          borderRadius: "14px",
        }}
      >
        <Box
          component="img"
          src={logoCorporativo}
          alt=""
          aria-hidden="true"
          sx={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
          }}
        />
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, color: "primary.main" }}>
          Pago Express
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Portal de pagos
        </Typography>
      </Box>
    </Stack>
  );
}

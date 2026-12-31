import type { NextConfig } from "next";
import { validarFuso } from "./src/lib/fuso";

// Fuso errado vira cobrança com a data errada: melhor não subir.
validarFuso();

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;

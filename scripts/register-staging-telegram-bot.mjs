import "./prepare-arena-web.mjs";
import { execFileSync } from "node:child_process";
execFileSync("bun",["scripts/arena-check.ts"],{stdio:"inherit"});

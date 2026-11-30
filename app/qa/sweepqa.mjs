import { env, send } from "./lib.mjs";
await send("qa", env.MAINNET_FLOAT_ADDRESS, "all", "return the QA wallet's QIE to the trial fund");

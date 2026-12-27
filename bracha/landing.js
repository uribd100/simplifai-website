import { CONFIG } from "./config.js";
import { applyPay } from "./pay.js";
applyPay(document, CONFIG.payUrl);

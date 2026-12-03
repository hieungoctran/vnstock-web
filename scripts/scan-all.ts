// Usage: npm run scan -- [VN30|HOSE|ALL]   (default ALL)
import { runScan, type ScanSet } from "../src/lib/scan";

const set = (process.argv[2]?.toUpperCase() ?? "ALL") as ScanSet;
const t = Date.now();
const st = await runScan(set, (s) => console.log(new Date().toLocaleTimeString(), s));
console.log(`Xong ${set}: ${st.done - st.failed}/${st.total} mã, lỗi ${st.failed}, ${Math.round((Date.now() - t) / 1000)} giây`);

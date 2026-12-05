import {defineConfig} from "@playwright/test";
export default defineConfig({
 testDir:"./tests",testMatch:"*.spec.ts",workers:1,timeout:180000,expect:{timeout:20000},
 use:{baseURL:"http://127.0.0.1:3000",channel:process.env.FLOWGRID_TEST_BROWSER??"msedge",trace:"off",launchOptions:{args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}},
 webServer:{command:"npm run start -- --hostname 127.0.0.1 --port 3000",url:"http://127.0.0.1:3000",reuseExistingServer:false,timeout:45000,
 env:{FLOWGRID_BACKEND_URL:"http://127.0.0.1:8000",FLOWGRID_DASHBOARD_ORIGIN:"http://127.0.0.1:3000"}},
});

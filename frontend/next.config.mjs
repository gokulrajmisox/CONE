/** @type {import('next').NextConfig} */
const config = {poweredByHeader:false,outputFileTracingRoot:process.cwd(),headers:async()=>[{source:"/:path*",headers:[{key:"Referrer-Policy",value:"no-referrer"},{key:"X-Content-Type-Options",value:"nosniff"},{key:"X-Frame-Options",value:"DENY"},{key:"Content-Security-Policy",value:"frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"}]}]};
export default config;

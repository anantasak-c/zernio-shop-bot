import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // ไม่ให้ next dev สร้างไฟล์ AGENTS.md ในโปรเจกต์
  agentRules: false,
  // รูปสินค้าถูกย่อในเบราว์เซอร์ก่อนส่ง จึงไม่เกินนี้
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: '2mb' } },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // ใช้ no-referrer ไม่ได้ เพราะฟอร์มที่กดก่อนหน้าโหลดเสร็จจะถูก Next ปฏิเสธ (Origin เป็น null)
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
}

export default config

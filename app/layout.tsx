import type { Metadata } from 'next';
import './globals.css';
const site=process.env.NEXT_PUBLIC_SITE_URL||'https://mediaease.example';
export const metadata:Metadata={metadataBase:new URL(site),title:{default:'MediaEase — Free Online Audio & Video Tools',template:'%s | MediaEase'},description:'Free browser-based audio and video tools. Trim, merge, convert and edit media privately on your device. No uploads, installs or accounts.',applicationName:'MediaEase',openGraph:{type:'website',siteName:'MediaEase',title:'MediaEase — Free Online Audio & Video Tools',description:'Simple, private media tools that run in your browser.',url:site},twitter:{card:'summary_large_image',title:'MediaEase — Free Online Audio & Video Tools',description:'Free online audio and video utilities. Files stay on your device.'},robots:{index:true,follow:true}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}

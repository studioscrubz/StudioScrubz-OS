import OrientationInvite from "./OrientationInvite";
export const metadata = { referrer: "no-referrer", robots: { index: false, follow: false } } as const;
export default async function Page({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 return <OrientationInvite token={token}/>;
}

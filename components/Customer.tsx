"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Profile, CustomerResponse } from "@/lib/customer";

const Customer = createContext<Profile | null | undefined>(undefined);
export const useCustomer = () => useContext(Customer);
export async function customerRequest(data?:object,history=false):Promise<CustomerResponse>{
  try {
    const res=await fetch("/api/customer"+(history?"?view=history":data&&"action" in data&&data.action==="return"?"?view=return":""),{
      cache:"no-store",credentials:"same-origin",redirect:"error",
      ...(data?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{}),
      signal:AbortSignal.timeout(32000)
    });
    return await res.json();
  } catch {
    return {error:"Chưa thể kết nối với GUO. Vui lòng thử lại."};
  }
}
// Do not store customer information in the cart or in localStorage.
// Use one channel per page. BroadcastChannel excludes only the sending
// instance, so a separate sender would also reload the form that just saved.
let sessionChannel:BroadcastChannel|undefined;
function channelForPage(){
  if(typeof BroadcastChannel==="undefined")return;
  return sessionChannel??=new BroadcastChannel("guo-customer");
}
export function listenSession(refresh:()=>void){
  const channel=channelForPage();
  const restore=(e:PageTransitionEvent)=>{if(e.persisted) refresh();};
  window.addEventListener("pageshow",restore);
  channel?.addEventListener("message",refresh);
  return ()=>{window.removeEventListener("pageshow",restore);channel?.removeEventListener("message",refresh);};
}
export function notifySession(){
  channelForPage()?.postMessage("refresh");
}
export function CustomerProvider({children}:{children:ReactNode}){
  const [profile,set]=useState<Profile|null>();
  useEffect(()=>{
    let epoch=0;
    function refresh(){
      const id=++epoch;
      set(undefined);
      void customerRequest().then(r=>{if(epoch===id)set(r.profile||null);});
    }
    const stop=listenSession(refresh);
    refresh();
    return ()=>{epoch++;stop();};
  },[]);
  return <Customer.Provider value={profile}>{children}</Customer.Provider>;
}

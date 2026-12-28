import type { Metadata } from "next";
import MyAccount from "./MyAccount";
export const metadata:Metadata={title:"Tài khoản của tôi | GUO",robots:{index:false,follow:false}};
export default function Page(){return <MyAccount/>;}

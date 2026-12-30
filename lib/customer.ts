export type Details = {name:string; phone:string; address:string};
export type Profile = Details & { email:string; verified:boolean };
export type ReturnItem={sku:string;title:string;qty:number};
export type ReturnRequest={reason:string;items:{sku:string;qty:number}[];photos:string[]};
export type Purchases = {
  points:number;
  rank:string;
  orders:{ref:string; date:string; total:number; status:string; earned?:number; canReceive?:true; items?:ReturnItem[]; feedback?:string; returnItems?:string}[];
  events:{type:string; date:string; points:number; code:string; status:string; orderRef?:string; total?:number}[];
};
export type PrivacyChoices = {personalize:boolean; offers:boolean};
export type CustomerResponse = {privacy?:PrivacyChoices; profile?:Profile|null; history?:Purchases; error?:string; sent?:boolean; issuedAt?:number; resetAuthorized?:boolean};

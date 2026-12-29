export type Details = {name:string; phone:string; address:string};
export type Profile = Details & { email:string; verified:boolean };
export type Purchases = {
  points:number;
  rank:string;
  orders:{ref:string; date:string; total:number; status:string; earned?:number; canReceive?:true}[];
  events:{type:string; date:string; points:number; code:string; status:string; orderRef?:string; total?:number}[];
};
export type CustomerResponse = {profile?:Profile|null; history?:Purchases; error?:string; sent?:boolean; issuedAt?:number; resetAuthorized?:boolean};

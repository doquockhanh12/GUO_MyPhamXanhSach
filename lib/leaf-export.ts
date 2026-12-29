import {crc32,deflateRawSync} from 'node:zlib';

// One small workbook, made from the public reward settings only. All strings
// are fixed labels, all values are numbers. No business records are exported.
function zip(files:Record<string,string>){
  const data:Buffer[]=[],directory:Buffer[]=[];
  let offset=0;
  for(const [path,content] of Object.entries(files)){
    const name=Buffer.from(path),src=Buffer.from(content),compressed=deflateRawSync(src);
    const header=Buffer.alloc(30),dir=Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20,4); header.writeUInt16LE(8,8);
    header.writeUInt16LE(33,12);header.writeUInt32LE(crc32(src),14);header.writeUInt32LE(compressed.length,18);
    header.writeUInt32LE(src.length,22);header.writeUInt16LE(name.length,26);
    dir.writeUInt32LE(0x02014b50);dir.writeUInt16LE(20,4);header.copy(dir,6,4,30);dir.writeUInt32LE(offset,42);
    data.push(header,name,compressed);directory.push(dir,name);
    offset+=header.length+name.length+compressed.length;
  }
  const central=Buffer.concat(directory),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length/2,8);end.writeUInt16LE(directory.length/2,10);
  end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
  return new Uint8Array(Buffer.concat([...data,central,end]));
}
export function rewardWorkbook(p:{unit:number;minimum:number;days:number;rewards:number[][]}){
 const ns='http://schemas.openxmlformats.org/',ss=ns+'spreadsheetml/2006/main',rel=ns+'officeDocument/2006/relationships';
 const rows=[
  ['GUO · Tích Lá và voucher'],['Số đồng cho 1 Lá',p.unit],['Ngưỡng chung (đ)',p.minimum],['Hạn dùng (ngày)',p.days],[],
  ['Số Lá cần đổi','Voucher (đ)','Đơn tối thiểu (đ)'],
  ...p.rewards.map(([cost,amount])=>[cost,amount,Math.max(p.minimum,amount+1)])
 ];
 const cells=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
    const ref='ABC'[j]+(i+1);
    if(typeof v==='number')return '<c r="'+ref+'" s="2"><v>'+v+'</v></c>';
    return '<c r="'+ref+'" t="inlineStr" s="1"><is><t>'+v+'</t></is></c>';
 }).join('')+'</row>').join('');
 const types=['workbook','worksheets/sheet1','styles'].map((n,i)=>'<Override PartName="/xl/'+n+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+['sheet.main','worksheet','styles'][i]+'+xml"/>').join('');
 const links=(items:string[][])=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+items.map(([name,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+name+'" Target="'+path+'"/>').join('')+'</Relationships>';
 return zip({
  '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types+'</Types>',
  '_rels/.rels':links([['officeDocument','xl/workbook.xml']]),
  'xl/workbook.xml':'<workbook xmlns="'+ss+'" xmlns:r="'+rel+'"><sheets><sheet name="Tích Lá và voucher" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':links([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']]),
  'xl/styles.xml':'<styleSheet xmlns="'+ss+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FF10574F"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ss+'"><cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="3" width="23" customWidth="1"/></cols><sheetData>'+cells+'</sheetData></worksheet>'
 });
}

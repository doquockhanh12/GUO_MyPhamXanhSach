<?php
/**
 * Plugin Name: GUO CRM Bridge (EC213)
 * Description: Demo tích hợp WooCommerce với Odoo Education JSON-2, sổ Lá và nhắc mua lại.
 * Version: 0.1.3
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 * Author: GUO EC213 - Prototype
 */
if (!defined('ABSPATH')) exit;
final class GUO_CRM_Bridge {
    const HOST = 'https://edu-uit-crm-guo-ec213.odoo.com';
    const OPT = 'guo_crm_bridge_config';
    const F = array('customer'=>'x_studio_partner_id','order'=>'x_studio_sale_order','type'=>'x_studio_event_type','points'=>'x_studio_points','sku'=>'x_studio_sku','event'=>'x_studio_date','due'=>'x_studio_due_date','coupon'=>'x_studio_coupon','status'=>'x_studio_status','note'=>'x_studio_note');
    public static function cfg() {
        return wp_parse_args(get_option(self::OPT, array()), array('key'=>'','webhook'=>'','team'=>'1','model'=>'x_guo_customer_care','sku'=>'42129-V42386','days'=>30,'mapping'=>'{}'));
    }
    public static function api($model,$method,$args=array()) {
        $c=self::cfg();
        if (!$c['key']) throw new RuntimeException('Chưa nhập API key Odoo.');
        if (!preg_match('/^[a-z0-9_.]+$/D',$model) || !preg_match('/^[a-z0-9_]+$/D',$method)) throw new RuntimeException('Tên model/method không hợp lệ.');
        $r=wp_safe_remote_post(self::HOST.'/json/2/'.$model.'/'.$method,array(
            'timeout'=>20,'redirection'=>0,'headers'=>array('Authorization'=>'Bearer '.$c['key'],'Content-Type'=>'application/json','X-Odoo-Database'=>'edu-uit-crm-guo-ec213'),
            'body'=>wp_json_encode((object)$args)
        ));
        if (is_wp_error($r)) throw new RuntimeException("Không kết nối được Odoo: $model/$method.");
        $http=wp_remote_retrieve_response_code($r);
        $res=json_decode(wp_remote_retrieve_body($r),true);
        if ($http<200 || $http>=300 || json_last_error()!==JSON_ERROR_NONE) {
            // Không đưa body/trace hoặc credential ra log trình duyệt.
            $kind=is_array($res)&&isset($res['name'])?sanitize_text_field($res['name']):'API error';
            throw new RuntimeException("$model/$method — HTTP $http ($kind).");
        }
        return $res;
    }
    public static function find($m,$domain,$fields,$limit=2,$order='id asc') {
        return self::api($m,'search_read',array('domain'=>$domain,'fields'=>$fields,'limit'=>$limit,'order'=>$order));
    }
    public static function create($m,$v) {
        $r=self::api($m,'create',array('vals_list'=>array($v)));
        $id=is_array($r)?intval(reset($r)):intval($r);
        if (!$id) throw new RuntimeException("Odoo không trả ID khi tạo $m.");
        return $id;
    }
    public static function write($m,$id,$v) {
        if (self::api($m,'write',array('ids'=>array((int)$id),'vals'=>$v))!==true) throw new RuntimeException("Không cập nhật được $m.");
    }
    public static function demo_email($email) {
        // Prototype chỉ cho danh tính hư cấu, không gửi email thật.
        $email=strtolower(sanitize_email($email));
        if (!is_email($email) || !preg_match('/@(?:[a-z0-9-]+\.)*example\.com$/D',$email)) throw new RuntimeException('Chỉ dùng email kiểm thử thuộc example.com.');
        return $email;
    }
    public static function team() {
        $team=trim(self::cfg()['team']);
        $domain=ctype_digit($team)?array(array('id','=',intval($team))):array(array('name','=',$team));
        $x=self::api('crm.team','search_read',array('domain'=>$domain,'fields'=>array('id','name'),'limit'=>2,'context'=>array('lang'=>'vi_VN')));
        if (count($x)!==1) throw new RuntimeException('Chưa khớp tên bộ phận sales. Kiểm tra cấu hình.');
        return intval($x[0]['id']);
    }
    public static function partner($email,$name='',$phone='',$create=true) {
        $email=self::demo_email($email);
        $x=self::api('res.partner','search_read',array('domain'=>array(array('email','=ilike',$email)), 'fields'=>array('id','name','email','active'),'limit'=>2,'context'=>array('active_test'=>false)));
        if(count($x)>1) throw new RuntimeException('Có nhiều liên hệ cùng email; cần xử lý thủ công.');
        if($x) {
            if (!$x[0]['active']) throw new RuntimeException('Liên hệ đã lưu trữ; cần kiểm tra thủ công.');
            return (int)$x[0]['id'];
        }
        if (!$create) return 0;
        return self::create('res.partner',array('name'=>$name?:$email,'email'=>$email,'phone'=>$phone));
    }
    public static function locked($fn) {
        // Khoá chung cho một WordPress demo, không phải khóa phân tán đa website.
        if (!add_option('guo_crm_bridge_lock',time(),'','no')) throw new RuntimeException('Đang đồng bộ hoặc khoá còn tồn tại. Chờ rồi thử lại.');
        try { return $fn(); } finally { delete_option('guo_crm_bridge_lock'); }
    }
    public static function log($message) {
        $l=get_option('guo_crm_bridge_log',array());
        array_unshift($l,wp_date('Y-m-d H:i:s').' — '.sanitize_text_field($message));
        update_option('guo_crm_bridge_log',array_slice($l,0,50),false);
    }
    public static function order_note($order,$msg) {
        $order->update_meta_data('_guo_sync_message',$msg);
        $order->save();
        self::log('WC-'.$order->get_id().' | '.$msg);
    }
    public static function sync_customer($id) {
        $u=get_userdata($id); if(!$u || !self::cfg()['key']) return;
        try { self::locked(function()use($u){$p=self::partner($u->user_email,$u->display_name);self::log('Đăng ký khách demo → Odoo contact #'.$p);}); }
        catch(Throwable $e) { self::log('Đăng ký: '.$e->getMessage()); }
    }
    public static function product($sku) {
        if(!$sku) throw new RuntimeException('Sản phẩm WooCommerce thiếu SKU.');
        $x=self::find('product.product',array(array('default_code','=',$sku)),array('id','display_name','default_code'));
        if(count($x)!==1) throw new RuntimeException('SKU '.$sku.' không khớp duy nhất với Internal Reference của Odoo.');
        return (int)$x[0]['id'];
    }
    public static function order_sync($order) {
        if (!is_a($order,'WC_Order')) throw new RuntimeException('Không tìm thấy đơn WooCommerce.');
        if (!$order->get_customer_id()) throw new RuntimeException('Demo yêu cầu đăng nhập trước khi mua.');
        $account=get_userdata($order->get_customer_id());
        if(!$account || strtolower($account->user_email)!==strtolower($order->get_billing_email())) throw new RuntimeException('Email thanh toán phải trùng tài khoản demo.');
        if(!in_array($order->get_status(),array('processing','completed','on-hold'),true)) throw new RuntimeException('Chỉ đồng bộ đơn processing/on-hold/completed.');
        if($order->get_currency()!=='VND' || abs($order->get_total_tax())>0.01 || abs($order->get_shipping_total())>0.01 || $order->get_items('fee') || $order->get_total_refunded()>0) throw new RuntimeException('Demo chỉ hỗ trợ VND, miễn phí ship, thuế 0, không phụ phí/hoàn tiền.');
        $partner=self::partner($order->get_billing_email(),$order->get_formatted_billing_full_name(),$order->get_billing_phone());
        $ref='WC-'.$order->get_id();
        $found=self::find('sale.order',array(array('client_order_ref','=',$ref)),array('id','name','partner_id','amount_total','state'));
        if(count($found)>1) throw new RuntimeException('Trùng mã tham chiếu Odoo '.$ref);
        if(!$found) {
            $fields=self::api('sale.order.line','fields_get',array('attributes'=>array('type')));
            $tax=isset($fields['tax_ids'])?'tax_ids':(isset($fields['tax_id'])?'tax_id':'');
            if(!$tax) throw new RuntimeException('Chưa xác minh được trường thuế đơn bán.');
            $lines=array();
            foreach($order->get_items() as $item) {
                $p=$item->get_product(); if(!$p) throw new RuntimeException('Thiếu sản phẩm.');
                $qty=(float)$item->get_quantity(); if($qty<=0) throw new RuntimeException('Số lượng không hợp lệ.');
                $lines[]=array(0,0,array('product_id'=>self::product($p->get_sku()),'product_uom_qty'=>$qty,'price_unit'=>round($item->get_total()/$qty,4),$tax=>array(array(6,0,array()))));
            }
            if(!$lines) throw new RuntimeException('Đơn không có dòng sản phẩm.');
            $id=self::create('sale.order',array('partner_id'=>$partner,'client_order_ref'=>$ref,'team_id'=>self::team(),'order_line'=>$lines));
            $found=self::find('sale.order',array(array('id','=',$id)),array('id','name','partner_id','amount_total','state'));
        }
        if (!$found || (int)$found[0]['partner_id'][0]!==$partner) throw new RuntimeException('Khách hàng Odoo không khớp; dừng.');
        if(abs((float)$found[0]['amount_total']-(float)$order->get_total())>1) throw new RuntimeException('Tổng tiền Woo/Odoo lệch; cần sửa trước khi ghi nhận Lá.');
        $order->update_meta_data('_guo_odoo_sale_id',(int)$found[0]['id']);
        self::order_note($order,'Odoo '.$found[0]['name'].' (#'.$found[0]['id'].') | khớp tổng '.round($order->get_total()).' VND');
        return $found[0];
    }
    public static function checkout($order_id) {
        if (!self::cfg()['key']) return;
        $o=wc_get_order($order_id); if (!$o) return;
        // Classic hook có thể chạy khi đơn còn pending; hook đổi trạng thái sẽ thử lại.
        if(!in_array($o->get_status(),array('processing','completed','on-hold'),true)) return;
        try{self::locked(function()use($o){self::order_sync($o);});}
        catch(Throwable $e){self::order_note($o,'Lỗi đồng bộ: '.$e->getMessage());}
    }
    public static function block_checkout($order) { if(is_a($order,'WC_Order')) self::checkout($order->get_id()); }
    public static function status_change($id,$from,$to,$order) {
        if(in_array($to,array('processing','completed','on-hold'),true)) self::checkout($id);
        if(in_array($to,array('refunded','cancelled'),true)) self::log('WC-'.$id.' đã hủy/hoàn: cần đối soát Lá/voucher; không tự điều chỉnh.');
    }
    public static function model() {
        $m=self::cfg()['model'];
        if(!preg_match('/^x_[a-z0-9_]+$/D',$m)) throw new RuntimeException('Tên kỹ thuật model Studio phải bắt đầu x_.');
        return $m;
    }
    public static function fields() {
        static $mapped=null;
        if($mapped!==null)return $mapped;
        $f=self::api(self::model(),'fields_get',array('attributes'=>array('string','type','relation'),'context'=>array('lang'=>'vi_VN')));
        $spec=array(
            'customer'=>array('many2one','res.partner',array('contact','liên hệ','customer','khách hàng')),
            'order'=>array('many2one','sale.order',array('sale order','đơn bán hàng','đơn bán')),
            'type'=>array('char','',array('event type')),
            'points'=>array('integer','',array('points')),
            'sku'=>array('char','',array('sku')),
            'event'=>array('date','',array('date','ngày','event date')),
            'due'=>array('date','',array('due date')),
            'coupon'=>array('char','',array('coupon')),
            'status'=>array('char','',array('status')),
            'note'=>array('text','',array('note'))
        );
        $override=json_decode(self::cfg()['mapping']??'{}',true);
        $result=array();
        foreach($spec as $k=>$rule) {
            $matches=array();
            foreach($f as $name=>$meta) {
                if(($meta['type']??'')!==$rule[0]||($rule[1]&&($meta['relation']??'')!==$rule[1]))continue;
                if(!empty($override[$k])){if($name===$override[$k])$matches[]=$name;}
                elseif($name===self::F[$k])$matches[]=$name;
            }
            if(count($matches)!==1)throw new RuntimeException('Không khớp duy nhất field '.$k.'; cấu hình tên kỹ thuật Studio ở Bridge.');
            $result[$k]=$matches[0];
        }
        if(count(array_unique($result))!==count($result))throw new RuntimeException('Các trường Studio bị ánh xạ trùng.');
        return $mapped=$result;
    }
    public static function event_fields() { return array_merge(array('id','x_name'),array_values(self::fields())); }
    public static function event($name) {
        $r=self::find(self::model(),array(array('x_name','=',$name)),self::event_fields(),2);
        if(count($r)>1) throw new RuntimeException('Trùng sự kiện '.$name.' trong Odoo.');
        return $r?$r[0]:null;
    }
    public static function put_event($name,$v) {
        $existing=self::event($name);
        $vals=array('x_name'=>$name);
        foreach($v as $k=>$value) $vals[self::fields()[$k]]=$value;
        if($existing) {self::write(self::model(),$existing['id'],$vals);return (int)$existing['id'];}
        return self::create(self::model(),$vals);
    }
    public static function events($partner,$type=null) {
        $d=array(array(self::fields()['customer'],'=',(int)$partner));
        if($type!==null) $d[]=array(self::fields()['type'],'=',$type);
        $rows=self::find(self::model(),$d,self::event_fields(),501,'id desc');
        if(count($rows)>500) throw new RuntimeException('Vượt phạm vi demo 500 giao dịch; cần phân trang.');
        return $rows;
    }
    public static function balance($partner) {
        return self::balance_from_events(self::events($partner));
    }
    private static function balance_from_events($events) {
        $n=0; foreach($events as $r) if(in_array($r[self::fields()['type']],array('Earn','Redeem'),true)) $n+=(int)$r[self::fields()['points']];
        return $n;
    }
    public static function delivery($sale_id) {
        $r=self::find('sale.order',array(array('id','=',$sale_id)),array('state','picking_ids','order_line'));
        if(!$r || $r[0]['state']!=='sale' || !$r[0]['picking_ids']) return false;
        $lines=self::find('sale.order.line',array(array('id','in',$r[0]['order_line'])),array('display_type','product_uom_qty','qty_delivered'),500);
        $count=0;
        foreach($lines as $line) {
            if($line['display_type']) continue;
            $count++;
            if((float)$line['qty_delivered']+0.0001<(float)$line['product_uom_qty']) return false;
        }
        if(!$count) return false;
        $picks=self::find('stock.picking',array(array('id','in',$r[0]['picking_ids']),array('picking_type_code','=','outgoing')),array('state','date_done'),500);
        $dates=array();
        foreach($picks as $p) {
            if($p['state']==='cancel') continue;
            if($p['state']!=='done'||!$p['date_done']) return false;
            $dates[]=(new DateTimeImmutable($p['date_done'],new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d');
        }
        return $dates?max($dates):false;
    }
    public static function earned($total) { return max(0,(int)floor(((float)$total)/300000)); }
    public static function count_sku($order,$sku) {
        $qty=0; foreach($order->get_items() as $i){$p=$i->get_product();if($p&&$p->get_sku()===$sku)$qty+=(float)$i->get_quantity();}
        return $qty;
    }
    public static function reconcile($order) {
        $s=self::order_sync($order);
        $delivered=self::delivery($s['id']);
        if(!$delivered) { self::log('WC-'.$order->get_id().' chưa giao đủ — chưa cộng Lá.'); return false; }
        $p=(int)$s['partner_id'][0]; $name='GUO-EARN-WC-'.$order->get_id();
        if(!self::event($name)) {
            $pts=self::earned($order->get_total());
            self::put_event($name,array('customer'=>$p,'order'=>(int)$s['id'],'type'=>'Earn','points'=>$pts,'sku'=>self::count_sku($order,self::cfg()['sku'])===1.0?self::cfg()['sku']:'','event'=>$delivered,'status'=>'Delivered','note'=>'WC-'.$order->get_id().' | '.round($order->get_total()).' VND; Odoo đã giao đủ.'));
            self::log($name.' +'.$pts.' Lá.');
        } else self::log($name.' đã tồn tại — không cộng trùng.');
        return $p;
    }
    public static function date_add($date,$days) {return (new DateTimeImmutable($date,new DateTimeZone('Asia/Ho_Chi_Minh')))->modify(sprintf('%+d days',$days))->format('Y-m-d');}
    public static function day_diff($start,$end) {return (int)(new DateTimeImmutable($start))->diff(new DateTimeImmutable($end))->format('%r%a');}
    public static function today(){return wp_date('Y-m-d',null,new DateTimeZone('Asia/Ho_Chi_Minh'));}
    public static function interval($dates,$fallback) {
        $dates=array_values(array_unique($dates));sort($dates);
        $gaps=array();for($i=1;$i<count($dates);$i++) $gaps[]=self::day_diff($dates[$i-1],$dates[$i]);
        if(count($gaps)<2) return array((int)$fallback,'Chu kỳ giả định cấu hình (chưa đủ 3 ngày mua độc lập)');
        sort($gaps);$n=count($gaps);$median=$n%2?$gaps[(int)floor($n/2)]:($gaps[$n/2-1]+$gaps[$n/2])/2;
        return array(max(1,(int)round($median)),'Trung vị '.count($gaps).' khoảng cách giữa các lần giao cùng SKU');
    }
    public static function validate_history($user_id) {
        $orders=wc_get_orders(array('customer_id'=>$user_id,'limit'=>100,'orderby'=>'date','order'=>'DESC'));
        foreach($orders as $o) if($o->get_total_refunded()>0 || ($o->has_status('cancelled')&&$o->get_meta('_guo_odoo_sale_id'))) throw new RuntimeException('Có đơn hủy/hoàn cần đối soát trước khi cấp voucher.');
        if(count($orders)>=100) throw new RuntimeException('Lịch sử vượt giới hạn demo.');
        return $orders;
    }
    public static function coupon($event_name,$email,$amount,$minimum) {
        $code='guo-'.substr(hash_hmac('sha256',$event_name.'|'.$email,wp_salt('nonce')),0,16);
        $id=wc_get_coupon_id_by_code($code);
        if($id) return $code;
        $c=new WC_Coupon();$c->set_code($code);$c->set_discount_type('fixed_cart');$c->set_amount($amount);$c->set_minimum_amount($minimum);
        $c->set_email_restrictions(array($email));$c->set_usage_limit(1);$c->set_usage_limit_per_user(1);$c->set_individual_use(true);
        $c->set_date_expires(time()+7*DAY_IN_SECONDS);$c->set_description('GUO CRM demo | '.$event_name);
        if(!$c->save()) throw new RuntimeException('WooCommerce không lưu được coupon.');
        return $code;
    }
    public static function refill($uid,$asof='') {
        $u=get_userdata($uid);if(!$u) throw new RuntimeException('Không có khách hàng Woo.');
        $email=self::demo_email($u->user_email);$p=self::partner($email,'','',false);if(!$p) throw new RuntimeException('Chưa có liên hệ Odoo.');
        $orders=self::validate_history($uid);$byid=array();foreach($orders as $o)$byid[$o->get_id()]=$o;
        $sku=self::cfg()['sku'];$eligible=array();
        foreach(self::events($p,'Earn') as $r) {
            if(!preg_match('/^GUO-EARN-WC-(\d+)$/D',$r['x_name'],$m)) continue;
            $id=(int)$m[1];
            if(isset($byid[$id])&&$r[self::fields()['sku']]===$sku&&abs(self::count_sku($byid[$id],$sku)-1.0)<0.0001&&$r[self::fields()['event']]) $eligible[]=array('id'=>$id,'date'=>$r[self::fields()['event']],'sale'=>(int)$r[self::fields()['order']][0]);
        }
        if(!$eligible) {self::log('Chưa có đơn đã giao chứa đúng 1 đơn vị '.$sku.'.');return;}
        usort($eligible,function($a,$b){return strcmp($b['date'],$a['date'])?:($b['id']<=>$a['id']);});
        $last=$eligible[0];$dates=array_column($eligible,'date');
        list($cycle,$why)=self::interval($dates,self::cfg()['days']);
        $due=self::date_add($last['date'],$cycle);$real=self::today();$sim=$asof&&$asof!==$real;
        if(!$asof)$asof=$real;
        $base='GUO-PREDICT-'.$p.'-'.$last['id'];
        $existing=self::event($base);
        $note=$why.'; '.$cycle.' ngày; lần giao gần nhất '.$last['date'].'; WC-'.$last['id'].($sim?'; MỐC DEMO '.$asof:'; mốc thực '.$asof);
        // Không tạo/cập nhật voucher đã phát hành; giữ nguyên lịch sử.
        if($existing && $existing[self::fields()['status']]==='Issued') {self::log($base.' đã phát voucher; không phát trùng.');return;}
        $v=array('customer'=>$p,'order'=>$last['sale'],'type'=>'Refill','points'=>0,'sku'=>$sku,'event'=>$real,'due'=>$due,'status'=>'Predicted','note'=>$note);
        $diff=self::day_diff($asof,$due);
        $opt=(bool)get_user_meta($uid,'_guo_refill_optin',true);
        $newer=false;foreach($orders as $o)if($o->get_id()>$last['id']&&$o->has_status(array('pending','on-hold','processing'))&&self::count_sku($o,$sku)>0)$newer=true;
        if($opt&&!$newer&&$diff<=5&&$diff>=-7) {
            // Ghi trạng thái chờ để có thể retry sau lỗi; coupon mã xác định theo event.
            $v['status']='Pending';self::put_event($base,$v);
            $v['coupon']=self::coupon($base,$email,20000,250000);$v['status']='Issued';
        } else { $v['note'].=$opt?($newer?'; có đơn mới đang xử lý':'; chưa đến cửa sổ cấp mã'):'; chưa đồng ý nhận ưu đãi'; }
        self::put_event($base,$v);
        self::log($base.' | dự đoán '.$due.' | '.$v['status'].($sim?' (mốc demo)':''));
    }
    public static function redeem($uid) {
        $u=get_userdata($uid);$email=self::demo_email($u->user_email);$p=self::partner($email,'','',false);if(!$p)throw new RuntimeException('Chưa có liên hệ.');
        self::validate_history($uid);
        $redeems=self::events($p,'Redeem');
        $pending=null;
        foreach($redeems as $r) {
            if($r[self::fields()['status']]==='Pending') {$pending=$r;break;}
            if($r[self::fields()['status']]==='Issued'&&$r[self::fields()['coupon']]) {
                $c=new WC_Coupon($r[self::fields()['coupon']]);$exp=$c->get_date_expires();
                if($c->get_id()&&$c->get_usage_count()<1&&(!$exp||$exp->getTimestamp()>=time()))throw new RuntimeException('Đang có voucher đổi Lá chưa dùng.');
            }
        }
        if($pending)$name=$pending['x_name'];
        else {
            if(self::balance($p)<5)throw new RuntimeException('Chưa đủ 5 Lá.');
            $name='GUO-REDEEM-'.$p.'-'.wp_generate_uuid4();
            self::put_event($name,array('customer'=>$p,'type'=>'Redeem','points'=>-5,'event'=>self::today(),'status'=>'Pending','note'=>'Giữ chỗ 5 Lá để đổi voucher demo 100.000 VND.'));
        }
        $code=self::coupon($name,$email,100000,300000);
        self::put_event($name,array('coupon'=>$code,'status'=>'Issued'));
        self::log($name.' | hoàn tất đổi 5 Lá.');
    }
    public static function customer_notice($message,$type='success') {
        // admin-post.php does not always load Woo's frontend notice/session helpers.
        set_transient('guo_notice_'.get_current_user_id(),array('message'=>$message,'type'=>$type),300);
    }
    public static function account_url() {
        $url=get_permalink((int)get_option('woocommerce_myaccount_page_id'));
        return $url?:home_url('/');
    }
    public static function form() {
        if(!is_user_logged_in())return '<p>Vui lòng đăng nhập tài khoản khách hàng để gửi tư vấn.</p>';
        $u=wp_get_current_user();
        try { self::demo_email($u->user_email); }
        catch(RuntimeException $e) { return '<p>Vui lòng dùng tài khoản khách hàng demo thuộc miền example.com để gửi tư vấn.</p>'; }
        ob_start();
        ?><form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
        <?php wp_nonce_field('guo_consult'); ?>
        <input type="hidden" name="action" value="guo_consult">
        <p><label>Họ tên<br><input name="name" value="<?php echo esc_attr($u->display_name); ?>" required maxlength="100"></label></p>
        <p>Email: <?php echo esc_html($u->user_email); ?></p><p><label>Điện thoại demo<br><input name="phone" required maxlength="30" placeholder="0900000000"></label></p>
        <p><label>Nhu cầu tư vấn<br><textarea name="message" required maxlength="1000"></textarea></label></p>
        <button type="submit">Gửi tư vấn GUO</button></form><?php return ob_get_clean();
    }
    public static function consult() {
        if(!is_user_logged_in())wp_die('Cần đăng nhập.');check_admin_referer('guo_consult');
        $u=wp_get_current_user();
        try {
            $email=self::demo_email($u->user_email);
            $name=sanitize_text_field(wp_unslash($_POST['name']??''));$phone=sanitize_text_field(wp_unslash($_POST['phone']??''));$msg=sanitize_textarea_field(wp_unslash($_POST['message']??''));
            if(!$name||!$phone||!$msg||strlen($msg)>4000)throw new RuntimeException('Điền đủ tên, điện thoại, mô tả.');
            if(get_transient('guo_form_'.$u->ID))throw new RuntimeException('Vui lòng đợi 20 giây trước khi gửi lần tiếp.');
            set_transient('guo_form_'.$u->ID,1,20);
            $lead=self::locked(function()use($email,$name,$phone,$msg){
                $p=self::partner($email,$name,$phone);$team=self::team();$title='GUO-WP-'.wp_generate_uuid4().' | '.$name;
                $src=self::find('utm.source',array(array('name','=','Website WordPress')),array('id'));
                if(count($src)>1) throw new RuntimeException('Có nhiều Source Website WordPress.');
                $source=$src?(int)$src[0]['id']:self::create('utm.source',array('name'=>'Website WordPress'));
                $v=array('name'=>$title,'contact_name'=>$name,'email_from'=>$email,'phone'=>$phone,'description'=>wpautop(esc_html($msg)),'source_id'=>$source,'team_id'=>$team,'partner_id'=>$p,'type'=>'lead');
                $webhook=self::cfg()['webhook'];
                if($webhook) {
                    if(strpos($webhook,self::HOST.'/')!==0)throw new RuntimeException('Webhook phải thuộc database GUO.');
                    $r=wp_safe_remote_post($webhook,array('timeout'=>20,'redirection'=>0,'headers'=>array('Content-Type'=>'application/json'),'body'=>wp_json_encode($v)));
                    if(is_wp_error($r)||wp_remote_retrieve_response_code($r)<200||wp_remote_retrieve_response_code($r)>=300)throw new RuntimeException('Webhook Odoo lỗi. Kiểm tra Automation Rule.');
                    $rows=self::find('crm.lead',array(array('name','=',$title)),array('id'));
                    if(count($rows)!==1)throw new RuntimeException('Webhook trả kết quả nhưng chưa tìm thấy đúng một lead. Kiểm tra Odoo.');
                    return (int)$rows[0]['id'];
                }
                return self::create('crm.lead',$v);
            });
            self::log('Tư vấn → Odoo lead #'.$lead.(self::cfg()['webhook']?' (webhook)':' (JSON-2 trực tiếp)'));
            self::customer_notice('Đã ghi nhận yêu cầu tư vấn.','success');
        } catch(Throwable $e){self::log('Form: '.$e->getMessage());self::customer_notice('Chưa gửi thành công. Liên hệ quản trị để kiểm tra.','error');}
        wp_safe_redirect(self::account_url());exit;
    }
    public static function dashboard() {
        if(!is_user_logged_in()||!self::cfg()['key'])return;
        $u=wp_get_current_user();
        try { $email=self::demo_email($u->user_email); }
        catch(RuntimeException $e) {
            echo '<p>Để xem Lá và voucher, hãy đăng nhập bằng tài khoản khách hàng demo thuộc miền example.com.</p>';
            return;
        }
        echo '<section style="margin:2em 0;padding:1.2em;border:1px solid #9ab49c;border-radius:12px"><h2>GUO | Chăm sóc khách hàng</h2>';
        $notice=get_transient('guo_notice_'.$u->ID);
        if(is_array($notice)&&isset($notice['message'])) {
            echo '<p role="status">'.esc_html($notice['message']).'</p>';
            delete_transient('guo_notice_'.$u->ID);
        }
        try{
            $p=self::partner($email,'','',false);
            if(!$p){echo '<p>Chưa kết nối hồ sơ Odoo. Hồ sơ được tạo khi đăng ký hoặc mua hàng.</p>'; }
            else{
                $events=self::events($p);
                $bal=self::balance_from_events($events);
                $has_unused_reward=false;
                echo '<p><strong>'.esc_html($bal).' Lá</strong> / 5 Lá để đổi voucher.</p>';
                foreach($events as $r){
                    if($r[self::fields()['type']]==='Refill'&&$r[self::fields()['due']])echo '<p>'.esc_html($r[self::fields()['sku']]).' — dự kiến mua lại: '.esc_html($r[self::fields()['due']]).'</p>';
                    if($r[self::fields()['status']]==='Issued'&&$r[self::fields()['coupon']]) {
                        $c=new WC_Coupon($r[self::fields()['coupon']]);
                        if(!$c->get_id() || $c->get_status()!=='publish')continue;
                        $exp=$c->get_date_expires();
                        if($c->get_usage_count()>=1 || ($exp && $exp->getTimestamp()<time()))continue;
                        if(!in_array($email,array_map('strtolower',$c->get_email_restrictions()),true))continue;
                        $reward=$r[self::fields()['type']]==='Redeem';
                        $has_unused_reward=$has_unused_reward||$reward;
                        $title=$reward?'Đổi Lá':'Nhắc mua lại';
                        echo '<p><strong>'.esc_html($title).' · '.esc_html(number_format_i18n($c->get_amount())).' đ</strong>';
                        echo '<br>Đơn từ '.esc_html(number_format_i18n($c->get_minimum_amount())).' đ';
                        if($exp)echo ' · Hạn '.esc_html(wp_date('d/m/Y H:i',$exp->getTimestamp(),new DateTimeZone('Asia/Ho_Chi_Minh'))).' (giờ Việt Nam)';
                        echo '<br>Mã <code>'.esc_html($c->get_code()).'</code> · Dùng một lần với email của tài khoản này.</p>';
                    }
                }
                if($has_unused_reward)echo '<p>Hãy dùng voucher đổi Lá hiện có trước khi đổi tiếp.</p>';
                if($bal>=5 && !$has_unused_reward){echo '<form method="post" action="'.esc_url(admin_url('admin-post.php')).'">';wp_nonce_field('guo_redeem');echo '<input type="hidden" name="action" value="guo_redeem"><button type="submit">Đổi 5 Lá</button></form>';}
            }
            $opt=(bool)get_user_meta($u->ID,'_guo_refill_optin',true);
            echo '<form method="post" action="'.esc_url(admin_url('admin-post.php')).'">';wp_nonce_field('guo_optin');
            echo '<input type="hidden" name="action" value="guo_optin"><label><input type="checkbox" name="optin" value="1" '.checked($opt,true,false).'> Đồng ý nhận ưu đãi nhắc mua lại tại tài khoản này</label> <button type="submit">Lưu</button></form>';
        }catch(Throwable $e){echo '<p>Chưa đọc được dữ liệu chăm sóc từ Odoo. Hãy kiểm tra kết nối.</p>';}
        echo '</section>';
    }
    public static function customer_action() {
        if(!is_user_logged_in())wp_die('Cần đăng nhập.');
        $act=sanitize_key($_POST['action']??'');if(!in_array($act,array('guo_optin','guo_redeem'),true))wp_die('Action lỗi.');
        check_admin_referer($act);
        try{
            $uid=get_current_user_id();self::demo_email(wp_get_current_user()->user_email);
            if($act==='guo_optin'){update_user_meta($uid,'_guo_refill_optin',isset($_POST['optin'])?1:0);self::customer_notice('Đã lưu lựa chọn.','success');}
            else{self::locked(function()use($uid){self::redeem($uid);});self::customer_notice('Đã xử lý đổi Lá. Xem voucher bên dưới.','success');}
        }catch(Throwable $e){self::customer_notice(esc_html($e->getMessage()),'error');self::log('Tài khoản: '.$e->getMessage());}
        wp_safe_redirect(self::account_url());exit;
    }
    public static function menu(){add_submenu_page('woocommerce','GUO CRM Bridge','GUO CRM Bridge','manage_woocommerce','guo-crm-bridge',array(__CLASS__,'admin'));}
    public static function admin() {
        if(!current_user_can('manage_woocommerce'))return;
        $c=self::cfg();$msg='';
        if($_SERVER['REQUEST_METHOD']==='POST'&&isset($_POST['guo_action'])){
            check_admin_referer('guo_admin');$action=sanitize_key($_POST['guo_action']);
            try {
                if($action==='save'){
                    $key=trim(sanitize_text_field(wp_unslash($_POST['key']??'')));$hook=trim(esc_url_raw(wp_unslash($_POST['webhook']??'')));
                    if($key)$c['key']=$key;if(isset($_POST['clear_key']))$c['key']='';
                    if($hook){if(strpos($hook,self::HOST.'/')!==0)throw new RuntimeException('Webhook khác domain GUO.');$c['webhook']=$hook;}
                    if(isset($_POST['clear_webhook']))$c['webhook']='';
                    foreach(array('team','model','sku')as $x)$c[$x]=sanitize_text_field(wp_unslash($_POST[$x]??''));
                    $c['days']=max(1,min(365,(int)($_POST['days']??30)));$mapping=trim(wp_unslash($_POST['mapping']??'{}'));$decoded=json_decode($mapping,true);if(!is_array($decoded))throw new RuntimeException('Mapping phải là JSON object.');foreach($decoded as $k=>$val)if(!array_key_exists($k,self::F)||!is_string($val)||!preg_match('/^x_[a-z0-9_]+$/D',$val))throw new RuntimeException('Tên trường mapping không hợp lệ.');$c['mapping']=wp_json_encode((object)$decoded);update_option(self::OPT,$c,false);$msg='Đã lưu cấu hình.';
                }elseif($action==='test'){
                    $team=self::team();$product=self::product($c['sku']);$crm=self::find('res.partner',array(),array('id'),1);
                    $msg='Kết nối JSON-2 thành công | team #'.$team.' | SKU #'.$product;
                    try{$fields=self::api(self::model(),'fields_get',array('attributes'=>array('type','relation')));
                        foreach(array_merge(array('x_name'),array_values(self::fields()))as $field)if(!isset($fields[$field]))throw new RuntimeException('Thiếu field '.$field);
                        $msg.=' | Model đủ field: '.wp_json_encode(self::fields());
                    }catch(Throwable $e){$msg.=' | Model chưa sẵn sàng: '.$e->getMessage();}
                }elseif(in_array($action,array('sync','reconcile','refill'),true)){
                    $id=absint($_POST['order_id']??0);$o=wc_get_order($id);if(!$o)throw new RuntimeException('Nhập ID đơn Woo hợp lệ.');
                    self::locked(function()use($action,$o){
                        if($action==='sync')self::order_sync($o);
                        elseif($action==='reconcile'){if(self::reconcile($o))self::refill($o->get_customer_id());}
                        else{
                            $date=sanitize_text_field(wp_unslash($_POST['asof']??''));
                            if($date&&(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)||!checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4))))throw new RuntimeException('Ngày demo không hợp lệ.');
                            self::refill($o->get_customer_id(),$date);
                        }
                    });$msg='Đã chạy. Xem kết quả/ID trong nhật ký và Odoo.';
                }else throw new RuntimeException('Thao tác không hợp lệ.');
            }catch(Throwable $e){$msg='Lỗi: '.$e->getMessage();self::log($msg);}
        }
        ?>
        <div class="wrap"><h1>GUO CRM Bridge · EC213</h1><p>Prototype nhóm. Chỉ sử dụng dữ liệu demo example.com. Không nhập mật khẩu Odoo; chỉ dùng API key hạn ngắn.</p>
        <?php if($msg)echo '<div class="notice notice-info"><p>'.esc_html($msg).'</p></div>';?>
        <p>Database: <strong><?php echo esc_html(self::HOST); ?></strong></p>
        <form method="post"><?php wp_nonce_field('guo_admin');?><input type="hidden" name="guo_action" value="save">
        <table class="form-table"><tr><th>API key</th><td><input type="password" name="key" autocomplete="new-password" placeholder="<?php echo $c['key']?'Đã lưu (ẩn)':'Nhập key';?>"><label><input type="checkbox" name="clear_key"> Xóa key</label></td></tr>
        <tr><th>Webhook form (A7)</th><td><input type="password" name="webhook" autocomplete="off" placeholder="<?php echo $c['webhook']?'Đã lưu (ẩn)':'URL webhook Odoo';?>"><label><input type="checkbox" name="clear_webhook"> Xóa webhook</label><p>Để trống chưa có webhook: form gọi JSON-2 trực tiếp (A8), chưa đáp ứng rule A7.</p></td></tr>
        <?php foreach(array('team'=>'Bộ phận sales (ID hoặc tên chính xác)','model'=>'Model Studio (tên kỹ thuật)','sku'=>'SKU dự đoán','days'=>'Chu kỳ mặc định (ngày)')as $k=>$label){echo '<tr><th>'.esc_html($label).'</th><td><input name="'.esc_attr($k).'" value="'.esc_attr($c[$k]).'" required></td></tr>';}?>
        <tr><th>Field mapping (tùy chọn)</th><td><textarea name="mapping" rows="4" cols="65"><?php echo esc_textarea($c['mapping']);?></textarea><p>Để {} dùng tên trường kỹ thuật đã xác minh. Nếu không khớp, nhập JSON ví dụ {"customer":"x_studio_partner_id","event":"x_studio_date"} theo tên kỹ thuật thực tế.</p></td></tr>
        </table><?php submit_button('Lưu cấu hình'); ?></form>
        <form method="post"><?php wp_nonce_field('guo_admin');?><button class="button" name="guo_action" value="test">Kiểm tra kết nối và model</button></form>
        <hr><h2>Đối soát đơn và chăm sóc</h2><p>Odoo là nguồn xác nhận đã giao. Hãy xác nhận/validate giao hàng trong Odoo trước khi đối soát.</p>
        <form method="post"><?php wp_nonce_field('guo_admin');?><label>ID đơn Woo <input type="number" name="order_id" min="1" required></label> <label>Ngày giả lập chỉ cho refill <input type="date" name="asof"></label>
        <p><button class="button" name="guo_action" value="sync">Đồng bộ đơn</button> <button class="button button-primary" name="guo_action" value="reconcile">Đối soát giao hàng + tích Lá</button> <button class="button" name="guo_action" value="refill">Chạy dự đoán / cấp voucher</button></p></form>
        <p>Trang tư vấn: thêm shortcode <code>[guo_consult]</code>. Tích Lá, dự kiến mua lại và voucher hiển thị ở My Account.</p>
        <h2>Nhật ký (không có key, token)</h2><pre style="white-space:pre-wrap;background:#fff;padding:16px"><?php echo esc_html(implode("\n",get_option('guo_crm_bridge_log',array())));?></pre></div>
        <?php
    }
    public static function cron(){
        if(!self::cfg()['key'] || !class_exists('WooCommerce'))return;
        try{
            self::locked(function(){
                $orders=wc_get_orders(array('status'=>array('processing','completed','on-hold'),'limit'=>10,'orderby'=>'date','order'=>'DESC'));
                $users=array();
                foreach($orders as $o){
                    try{
                        if(!self::event('GUO-EARN-WC-'.$o->get_id()))self::reconcile($o);
                        if($o->get_customer_id())$users[$o->get_customer_id()]=true;
                    }catch(Throwable $e){self::log('Auto WC-'.$o->get_id().': '.$e->getMessage());}
                }
                foreach(array_keys($users) as $uid){try{self::refill($uid);}catch(Throwable $e){self::log('Auto refill: '.$e->getMessage());}}
            });
        }catch(Throwable $e){self::log('Auto: '.$e->getMessage());}
    }
    public static function activate(){if(!wp_next_scheduled('guo_crm_hourly'))wp_schedule_event(time()+300,'hourly','guo_crm_hourly');}
    public static function deactivate(){wp_clear_scheduled_hook('guo_crm_hourly');}
    public static function boot(){
        if(!class_exists('WooCommerce'))return;
        add_action('admin_menu',array(__CLASS__,'menu'));
        add_action('woocommerce_created_customer',array(__CLASS__,'sync_customer'),10,1);
        add_action('woocommerce_checkout_order_processed',array(__CLASS__,'checkout'),10,1);
        add_action('woocommerce_store_api_checkout_order_processed',array(__CLASS__,'block_checkout'),10,1);
        add_action('woocommerce_order_status_changed',array(__CLASS__,'status_change'),10,4);
        add_action('guo_crm_hourly',array(__CLASS__,'cron'));
        add_shortcode('guo_consult',array(__CLASS__,'form'));
        add_action('admin_post_guo_consult',array(__CLASS__,'consult'));
        add_action('woocommerce_account_dashboard',array(__CLASS__,'dashboard'));
        add_action('admin_post_guo_optin',array(__CLASS__,'customer_action'));
        add_action('admin_post_guo_redeem',array(__CLASS__,'customer_action'));
    }
}
add_action('plugins_loaded',array('GUO_CRM_Bridge','boot'),20);
register_activation_hook(__FILE__,array('GUO_CRM_Bridge','activate'));
register_deactivation_hook(__FILE__,array('GUO_CRM_Bridge','deactivate'));
add_action('before_woocommerce_init',function(){
    if(class_exists('\Automattic\WooCommerce\Utilities\FeaturesUtil')) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables',__FILE__,true);
    }
});

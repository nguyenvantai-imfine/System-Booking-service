// Uses only isolated acceptance endpoints; test email inbox remains in memory.
const { chromium, request } = require('../logs/v4-browser/node_modules/playwright');
const fs=require('fs');
const {execFileSync}=require('child_process');
const path=require('path');
const freeze=process.env.FREEZE_ACCEPTANCE==='1';
const sqlCheck=(...args)=>execFileSync(process.env.TEST_PYTHON||'python',[path.join(__dirname,'check_freeze_evidence.py'),...args.map(String)],{stdio:'pipe'});
(async()=>{
 const api=await request.newContext({baseURL:'http://127.0.0.1:18080/api/v1/'});
 const checked=[];
 const json=async(path,method='get',data,token)=>{
  const r=await api[method](path,{data,headers:token?{Authorization:`Bearer ${token}`}:{}});
  if(!r.ok())throw new Error(`${method} ${path}: ${r.status()}`);return r.json();
 };
 const partner=(await json('auth/login','post',{ten_dang_nhap_hoac_email:'partner1',mat_khau:'123456'})).access_token;
 const suffix=Date.now();
 const hotel=await json('hotels','post',{ten_khach_san:`Browser ${suffix}`},partner);
 const kind=await json(`hotels/${hotel.id_khach_san}/room-types`,'post',{ten_loai_phong:'Browser Deluxe',gia_co_ban_mot_dem:1000000},partner);
 const room=await json(`room-types/${kind.id_loai_phong}/rooms`,'post',{so_phong:`UI-${suffix}`},partner);
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--renderer-process-limit=2']});
 try {
  let page=await browser.newPage();
  await page.route('**/*',route=>['image','font','media'].includes(route.request().resourceType()) ? route.abort() : route.continue());
  await page.goto('http://localhost:13000/login');
  await page.getByPlaceholder('admin@hotel.com').fill('admin');
  await page.locator('input[type=password]').fill('123456');
  await page.getByRole('button',{name:'Đăng Nhập',exact:true}).click();
  await page.waitForURL(url=>!url.pathname.includes('login'));
  for(const path of ['/Hotels','/Rooms','/Bookings','/Payments','/Users','/Notifications']){
   const response=await page.goto('http://localhost:13000'+path);
   if(!response.ok())throw new Error('Admin page '+path);checked.push('Admin '+path);
  }
  const adminPage=page;
  if(!freeze)await page.context().close();
  page=await browser.newPage();
  await page.route('**/*',route=>['image','font','media'].includes(route.request().resourceType()) ? route.abort() : route.continue());
  await page.goto('http://localhost:13001');
  await page.getByRole('button',{name:/Đăng nhập/i}).first().click();
  await page.getByPlaceholder('customer@hotel.com hoặc customer').fill('customer1');
  await page.locator('input[type=password]').fill('123456');
  await page.getByRole('button',{name:'Đăng nhập ngay',exact:true}).click();
  await page.waitForFunction(()=>!!localStorage.getItem('customer_token'));
  const start=new Date(Date.now()+15*86400000).toISOString().slice(0,10),end=new Date(Date.now()+17*86400000).toISOString().slice(0,10);
  const search=new URLSearchParams({keyword:hotel.ten_khach_san,check_in:start,check_out:end});
  await page.goto('http://localhost:13001/search?'+search);
  const availability=page.waitForResponse(r=>r.url().includes('/rooms/available')&&r.request().method()==='GET');
  await page.getByRole('link',{name:hotel.ten_khach_san,exact:true}).click();
  if(!(await availability).ok())throw new Error('Room availability failed');
  if(freeze){
   async function setRoomStatus(status){
    await adminPage.goto('http://localhost:13000/Rooms');
    await adminPage.getByPlaceholder('Tìm theo số phòng, hạng phòng, ghi chú...').fill(room.so_phong);
    const row=adminPage.getByRole('row').filter({hasText:room.so_phong});await row.waitFor();
    const changed=adminPage.waitForResponse(r=>r.url().includes(`/rooms/${room.id_phong}/status`)&&r.request().method()==='PATCH');
    await row.locator('select').selectOption(status);
    if(!(await changed).ok())throw Error('Admin room status failed');
    sqlCheck('room',room.id_phong,status);
    const refreshed=page.waitForResponse(r=>r.url().includes('/rooms/available')&&r.request().method()==='GET');
    await page.reload();const response=await refreshed;
    if(!response.ok())throw Error('Customer availability refresh failed');
    const rooms=await response.json();
    if(rooms.some(r=>r.id_phong===room.id_phong)!==(status==='AVAILABLE'))throw Error('Customer received wrong room availability');
    await page.waitForFunction(disabled=>{
     const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Chọn phòng & Đặt ngay'));
     return button&&button.disabled===disabled;
    },status==='MAINTENANCE');
   }
   await setRoomStatus('MAINTENANCE');
   checked.push('A: Admin room maintenance -> SQL -> Customer reload excludes room and disables booking');
   await setRoomStatus('AVAILABLE');
   checked.push('A: Admin restores room -> SQL -> Customer reload enables booking');
  }
  await page.getByRole('button',{name:'Chọn phòng & Đặt ngay',exact:true}).click();
  await page.waitForURL('**/booking/checkout?**');
  if(new URL(page.url()).searchParams.get('room_id')!==String(room.id_phong))throw new Error('Wrong selected room');
  checked.push('Browser hotel search -> real room availability -> selected room');
  await page.getByPlaceholder('Ví dụ: NGUYEN VAN A (như trên CCCD)').fill('Browser Customer');
  await page.getByPlaceholder('nguyenvana@gmail.com').fill('browser@example.com');
  await page.getByPlaceholder('0901234567').fill('0901234567');
  const otpResponse=page.waitForResponse(r=>r.url().includes('/generate-otp')&&r.request().method()==='POST');
  const createdResponse=freeze?page.waitForResponse(r=>new URL(r.url()).pathname.replace(/\/$/,'')==='/api/v1/bookings'&&r.request().method()==='POST'):null;
  await page.getByRole('button',{name:/Xác nhận và Thanh toán/}).click();
  const generated=await otpResponse; if(!generated.ok())throw new Error('Generate OTP HTTP '+generated.status());
  const txn=(await generated.json()).ma_giao_dich_gateway;
  if(freeze){
   const response=await createdResponse;if(!response.ok())throw Error('Customer booking creation failed');
   const created=await response.json();sqlCheck('booking',created.id_dat_phong,'PENDING_PAYMENT');
   await adminPage.goto('http://localhost:13000/Bookings');
   await adminPage.getByPlaceholder('Tìm theo mã booking, tên khách, email, SĐT...').fill(created.ma_booking);
   const row=adminPage.getByRole('row').filter({hasText:created.ma_booking});
   await row.getByText('Chờ thanh toán (Giữ chỗ)',{exact:true}).waitFor();
   checked.push('B: Customer UI booking -> SQL pending hold -> Admin booking list');
  }
  let code;
  for(let i=0;i<50&&!code;i++){
   const response=await fetch(process.env.MOCK_INBOX_URL+'/?txn='+encodeURIComponent(txn),{headers:{'X-Test-Inbox-Key':process.env.MOCK_INBOX_KEY}});
   if(response.ok)code=(await response.json()).code;else await new Promise(r=>setTimeout(r,200));
  }
  if(!code)throw new Error('Mock inbox timeout');
  const inputs=page.locator('input[maxlength="1"]');
  const verifyResponse=page.waitForResponse(r=>r.url().includes('/verify-otp')&&r.request().method()==='POST');
  for(let i=0;i<6;i++)await inputs.nth(i).fill(code[i]);
  const verified=await verifyResponse;
  if(!verified.ok())throw new Error('OTP verification HTTP '+verified.status());
  const payment=await verified.json();
  if(payment.trang_thai!=='SUCCESS')throw new Error('Payment not successful');
  await page.waitForURL('**/booking/success/**');
  await page.getByText('Đặt phòng thành công & Đã xác nhận',{exact:true}).waitFor();
  checked.push('Browser checkout -> real OTP -> confirmed E-ticket');
  const qr=page.locator('img[alt^="Mã QR Check-in:"]');
  const qrSource=await qr.getAttribute('src');
  if(new URL(qrSource).searchParams.get('data')!==payment.ma_booking)throw new Error('QR contains wrong booking code');
  checked.push('E-ticket QR encodes the confirmed booking code');
  if(process.env.VERIFY_QR_IMAGES==='1'){
   let imageResult;
   try{
    await page.route('https://api.qrserver.com/**',route=>route.continue());
    await qr.evaluate(img=>{const src=img.src;img.src='';img.src=src;});
    await page.waitForFunction(()=>{const img=document.querySelector('img[alt^="Mã QR Check-in:"]');return img&&img.complete&&img.naturalWidth>0;},null,{timeout:20000});
    imageResult={status:'PASS',check:'External QR image loaded and decoded by browser'};
   }catch(error){imageResult={status:'BLOCKED',error:error.message};}
   fs.writeFileSync('logs/v6-qr-image-results.json',JSON.stringify(imageResult,null,2));
  }
  const token=await page.evaluate(()=>localStorage.getItem('customer_token'));
  const booking=await json('bookings/'+payment.id_dat_phong,'get',undefined,token);
  if(booking.trang_thai!=='CONFIRMED')throw new Error('Booking was not confirmed');
  await page.goto('http://localhost:13001/my-bookings');
  await page.getByText(payment.ma_booking,{exact:false}).first().waitFor();
  checked.push('Browser booking history contains the confirmed booking');
  if(freeze){
   sqlCheck('booking',payment.id_dat_phong,'CONFIRMED');
   await adminPage.goto('http://localhost:13000/Bookings');
   await adminPage.getByPlaceholder('Tìm theo mã booking, tên khách, email, SĐT...').fill(payment.ma_booking);
   const row=adminPage.getByRole('row').filter({hasText:payment.ma_booking});
   await row.getByText('Đã xác nhận',{exact:true}).waitFor();
   adminPage.on('dialog',dialog=>dialog.accept());
   const cancelled=adminPage.waitForResponse(r=>r.url().includes(`/bookings/${payment.id_dat_phong}/cancel`)&&r.request().method()==='PATCH');
   await row.getByTitle('Hủy đơn & nhả phòng',{exact:true}).click();
   if(!(await cancelled).ok())throw Error('Admin cancellation failed');
   sqlCheck('booking',payment.id_dat_phong,'CANCELLED');
   const history=page.waitForResponse(r=>new URL(r.url()).pathname.replace(/\/$/,'')==='/api/v1/bookings'&&r.request().method()==='GET');
   await page.reload();const historyResponse=await history;if(!historyResponse.ok())throw Error('Customer history refresh failed');
   if(!(await historyResponse.json()).items.some(b=>b.id_dat_phong===payment.id_dat_phong&&b.trang_thai==='CANCELLED'))throw Error('Cancelled booking missing from customer history');
   await page.getByRole('link',{name:payment.ma_booking,exact:true}).locator('xpath=../..').getByText('Đã hủy',{exact:true}).waitFor();
   checked.push('B: Admin sees confirmed customer booking, cancels -> SQL -> Customer cancelled history');
   fs.writeFileSync('logs/freeze-ui-fixture.json',JSON.stringify({hotel_id:hotel.id_khach_san,room_id:room.id_phong,booking_id:payment.id_dat_phong,booking_code:payment.ma_booking,transaction:txn},null,2));
  }
  fs.writeFileSync('logs/v4-browser-results.json',JSON.stringify({status:'PASS',checks:checked},null,2));
  console.log('PASS: Browser login, admin pages, checkout, OTP, E-ticket and history');
 } finally {await browser.close();await api.dispose();}
})().catch(error=>{
 fs.writeFileSync('logs/v4-browser-results.json',JSON.stringify({status:error.message.includes('ERR_INSUFFICIENT_RESOURCES')?'BLOCKED':'FAIL',error:error.message},null,2));
 console.error(error.message);process.exitCode=1;
});

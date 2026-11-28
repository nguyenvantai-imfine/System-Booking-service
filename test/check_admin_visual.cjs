// Real production UI, isolated fixtures only; screenshots stay under ignored logs/.
const {chromium,request}=require('../logs/v4-browser/node_modules/playwright');
const fs=require('fs');
const root='logs/ui-polish';
const base='http://localhost:13000';
const routes=['/','/Users','/Hotels','/Rooms','/Bookings','/Payments','/Notifications'];
const assert=(condition,message)=>{if(!condition)throw Error(message)};
(async()=>{
 fs.mkdirSync(root,{recursive:true});
 const api=await request.newContext({baseURL:'http://127.0.0.1:18080/api/v1/'});
 const login=await api.post('auth/login',{data:{ten_dang_nhap_hoac_email:'admin',mat_khau:'123456'}});assert(login.ok(),'Fixture admin login failed');
 const token=(await login.json()).access_token;
 const name='polish_'+Date.now();
 const fixture=await api.post('admin/users',{headers:{Authorization:'Bearer '+token},data:{ten_dang_nhap:name,email:name+'@example.com',mat_khau:'Polish-test-password',vai_tro:'CUSTOMER'}});
 assert(fixture.status()===201,'Fixture creation failed');
 const results=[],errors=[],unexpectedHttp=[];
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const context=await browser.newContext();const page=await context.newPage();
  await page.route('**/*',r=>['image','font','media'].includes(r.request().resourceType())?r.abort():r.continue());
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
   if(!r.url().includes('/api/v1/')||r.status()<400)return;
   const path=new URL(r.url()).pathname,status=r.status(),method=r.request().method();
   const expected=(path.endsWith('/auth/login')&&status===401)||(path.endsWith('/admin/users')&&method==='POST'&&[400,422].includes(status))||(path.endsWith('/payments/simulate-ipn')&&status===404);
   if(!expected)unexpectedHttp.push({path,status,method});
  });
  async function settle(){await page.waitForTimeout(450);await page.waitForLoadState('networkidle')}
  async function shot(name,width){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`${root}/after-${name}-${width}.png`,fullPage:await page.getByRole('dialog').count()===0})}
  async function restored(trigger){return trigger.evaluate(el=>new Promise(resolve=>{const end=performance.now()+1000;const check=()=>{if(document.activeElement===el)return resolve(true);if(performance.now()>end)return resolve(false);requestAnimationFrame(check)};check()}))}
  async function modal(trigger,label,width){
   await trigger.click();const dialog=page.getByRole('dialog',{name:label,exact:true});await dialog.waitFor();
   assert(await dialog.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}),'Clipped dialog '+label);
   assert(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Horizontal dialog overflow '+label);
   assert(await dialog.evaluate(e=>e.contains(document.activeElement)),'Dialog did not receive focus '+label);
   assert(await dialog.locator('input,select,textarea').evaluateAll(items=>items.every(e=>e.type==='hidden'||e.labels.length||e.getAttribute('aria-label'))),'Unlabelled dialog field '+label);
   for(let i=0;i<15;i++)await page.keyboard.press('Tab');
   assert(await dialog.evaluate(e=>e.contains(document.activeElement)),'Focus escaped '+label);
   await shot('dialog-'+label.replace(/[^\p{L}\p{N}]+/gu,'-'),width);
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   assert(await restored(trigger),'Focus did not return '+label);
   results.push({check:'Dialog bounds, labels, focus trap, Escape/restore: '+label,width});
  }
  for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:900});await page.goto(base+'/login');
   await shot('login',width);
   if(!await page.evaluate(()=>localStorage.getItem('auth_token'))){
    await page.getByLabel('Email hoặc tên đăng nhập',{exact:true}).fill('admin');
    await page.getByLabel('Mật khẩu',{exact:true}).fill('incorrect-password');
    await page.getByRole('button',{name:'Đăng Nhập',exact:true}).click();
    await page.getByRole('alert').waitFor();assert(await page.getByLabel('Email hoặc tên đăng nhập',{exact:true}).inputValue()==='admin','Login error lost entered name');
    await page.getByLabel('Mật khẩu',{exact:true}).fill('123456');await page.getByRole('button',{name:'Đăng Nhập',exact:true}).click();await page.waitForURL(u=>u.pathname==='/');
    results.push({check:'Real wrong-password feedback then successful Admin login',width});
   }
   for(const route of routes){
    await page.goto(base+route);await settle();
    assert(await page.locator('main h1').count()===1,'Missing/duplicate page heading '+route);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page horizontal overflow '+route+' '+width);
    assert(await page.locator('main input,main select').evaluateAll(items=>items.every(e=>e.labels.length||e.getAttribute('aria-label'))),'Unlabelled page field '+route);
    for(const region of await page.locator('.admin-table-scroll').all()){
     assert(await region.getAttribute('tabindex')==='0'&&await region.getAttribute('aria-label'),'Inaccessible table scroll '+route);
     await region.focus();await page.keyboard.press('ArrowRight');
    }
    await shot(route.slice(1)||'overview',width);
    if(width<1024){
     const menu=page.getByRole('button',{name:'Mở điều hướng',exact:true});await menu.click();
     const drawer=page.getByRole('dialog',{name:'Điều hướng quản trị',exact:true});await drawer.waitFor();
     assert(await drawer.getByRole('link').count()===8,'Drawer has missing/extra routes');
     await shot('navigation',width);await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
     assert(await restored(menu),'Menu focus not restored');
     await menu.click();await page.getByRole('dialog',{name:'Điều hướng quản trị',exact:true}).getByRole('link',{name:'Người dùng',exact:true}).click();
     await page.waitForURL(u=>u.pathname==='/Users');await drawer.waitFor({state:'hidden'});
    }
    results.push({check:'Rendered route, labels, contained tables and navigation: '+route,width});
   }
   await page.goto(base+'/Users');await settle();
   const search=page.getByPlaceholder('Tìm theo ID, tên đăng nhập, email, số điện thoại...');await search.fill(name);await settle();
   const row=page.getByRole('row').filter({hasText:name});await row.waitFor();
   await modal(row.getByTitle('Xem chi tiết hồ sơ'),'Hồ sơ người dùng',width);
   await modal(row.getByTitle('Khóa tài khoản'),'Xác nhận trạng thái tài khoản',width);
   await modal(row.getByTitle('Xóa tài khoản vĩnh viễn'),'Xóa tài khoản',width);
   await modal(page.getByRole('button',{name:'Thêm Tài Khoản',exact:true}),'Tạo tài khoản người dùng',width);
   await page.goto(base+'/Hotels');await settle();
   await modal(page.getByRole('button',{name:'Thêm Khách Sạn',exact:true}),'Thêm khách sạn',width);
   await modal(page.getByTitle('Xem chi tiết',{exact:true}).first(),'Chi tiết khách sạn',width);
   await modal(page.getByTitle('Xóa mềm khách sạn').first(),'Xác nhận xóa khách sạn',width);
   await page.goto(base+'/Rooms');await settle();
   await modal(page.getByRole('button',{name:'+ Hạng Phòng',exact:true}),'Thêm hạng phòng',width);
   await modal(page.getByRole('button',{name:/Sinh Phòng Tự Động/i}),'Tạo phòng hàng loạt',width);
   await page.goto(base+'/Bookings');await settle();
   await modal(page.getByTitle('Xem chi tiết đơn').first(),'Chi tiết đặt phòng',width);
   await page.goto(base+'/Payments');await settle();
   await modal(page.getByRole('button',{name:/IPN/i}).first(),'Mô phỏng IPN sandbox',width);
  }
  await page.goto(base+'/Hotels');await settle();
  const sort=page.getByRole('columnheader').filter({hasText:'Khách Sạn'}).getByRole('button');
  await sort.focus();await page.keyboard.press('Enter');
  await sort.locator('.lucide-chevron-up').waitFor();
  const ascending=await page.locator('tbody tr td:nth-child(2)').allTextContents();
  await page.keyboard.press('Enter');await sort.locator('.lucide-chevron-down').waitFor();
  const descending=await page.locator('tbody tr td:nth-child(2)').allTextContents();
  assert(ascending.length>1&&JSON.stringify(ascending.slice().reverse())===JSON.stringify(descending),'Keyboard Hotel sort failed');
  results.push({check:'Existing Hotel sort works with keyboard Enter in both directions'});
  // Real duplicate-account response must remain visible without losing fields.
  await page.goto(base+'/Users');await settle();await page.getByRole('button',{name:'Thêm Tài Khoản',exact:true}).click();
  const form=page.getByRole('dialog',{name:'Tạo tài khoản người dùng',exact:true});
  await form.getByRole('button',{name:'Tạo Tài Khoản',exact:true}).click();
  assert(await form.locator('input:invalid').count()>0,'Required form validation is missing');
  results.push({check:'Native required-field validation prevents empty submit'});
  await form.getByLabel('Tên đăng nhập *',{exact:true}).fill('ab');
  await form.getByLabel('Email *',{exact:true}).fill(name+'@example.com');await form.getByLabel('Mật khẩu *',{exact:true}).fill('Polish-test-password');
  const validation=page.waitForResponse(r=>r.url().includes('/admin/users')&&r.request().method()==='POST');
  await form.getByRole('button',{name:'Tạo Tài Khoản',exact:true}).click();assert((await validation).status()===422,'Expected real structured 422');
  await form.getByRole('alert').waitFor();assert(await form.getByLabel('Tên đăng nhập *',{exact:true}).inputValue()==='ab','422 lost form values');
  results.push({check:'Real structured validation 422 renders text, preserves form and does not crash React'});
  await form.getByLabel('Tên đăng nhập *',{exact:true}).fill(name);await form.getByLabel('Email *',{exact:true}).fill(name+'@example.com');
  await form.getByLabel('Mật khẩu *',{exact:true}).fill('Polish-test-password');
  const duplicate=page.waitForResponse(r=>r.url().includes('/admin/users')&&r.request().method()==='POST');
  await form.getByRole('button',{name:'Tạo Tài Khoản',exact:true}).click();assert((await duplicate).status()===400,'Expected real duplicate rejection');
  await form.getByRole('alert').waitFor();assert(await form.getByLabel('Tên đăng nhập *',{exact:true}).inputValue()===name,'Form values lost after API error');
  await shot('duplicate-error',390);await page.keyboard.press('Escape');results.push({check:'Real duplicate 400, persistent inline feedback and preserved form values'});
  // Empty state and real pagination; no response is mocked.
  await page.getByPlaceholder('Tìm theo ID, tên đăng nhập, email, số điện thoại...').fill('no_matching_'+name);await settle();
  await page.getByText('Không tìm thấy tài khoản người dùng nào phù hợp.',{exact:true}).waitFor();
  await shot('empty-users',390);assert(await page.getByRole('row').count()===2,'Expected empty table');
  await page.getByRole('button',{name:'Đặt lại lọc',exact:true}).click();await settle();
  const next=page.getByRole('button',{name:'Trang sau',exact:true});if(await next.isEnabled()){
   const response=page.waitForResponse(r=>r.url().includes('/admin/users')&&new URL(r.url()).searchParams.get('page')==='2');
   await next.click();assert((await response).ok(),'Pagination failed');results.push({check:'Real pagination page 2'});
  }
  // One read failure is injected at transport level; assert honest error/retry UI.
  await page.route('**/api/v1/admin/users?*',route=>route.abort('connectionrefused'));
  await page.getByRole('button',{name:'Làm mới dữ liệu',exact:true}).click();await settle();
  await shot('connection-error',390);await page.getByText('Không thể tải danh sách người dùng. Vui lòng kiểm tra user-service.',{exact:true}).waitFor();
  await page.unroute('**/api/v1/admin/users?*');await page.getByRole('button',{name:'Làm mới dữ liệu',exact:true}).click();await settle();
  results.push({check:'Injected read transport failure shown honestly; real retry recovers'});
  let release;
  const delayed=new Promise(resolve=>{release=resolve});
  await page.route('**/api/v1/admin/users?*',async route=>{await delayed;await route.continue()});
  await page.getByRole('button',{name:'Làm mới dữ liệu',exact:true}).click();
  await page.getByText('Đang tải danh sách tài khoản...', {exact:true}).waitFor();
  await shot('loading-users',390);release();await settle();await page.unroute('**/api/v1/admin/users?*');
  results.push({check:'Loading feedback under controlled delay, followed by real backend response'});
  await page.goto(base+'/Payments');await settle();await page.getByRole('button',{name:/IPN/i}).first().click();
  const ipn=page.getByRole('dialog',{name:'Mô phỏng IPN sandbox',exact:true});
  await ipn.getByPlaceholder('VD: TXN-...').fill('UNKNOWN-'+name);
  const invalidIpn=page.waitForResponse(r=>r.url().includes('/payments/simulate-ipn')&&r.request().method()==='POST');
  await ipn.locator('button[type=submit]').click();assert((await invalidIpn).status()===404,'Unknown IPN did not return real 404');
  await ipn.getByRole('alert').waitFor();assert(await ipn.getByPlaceholder('VD: TXN-...').inputValue()==='UNKNOWN-'+name,'IPN input lost after backend error');
  await shot('ipn-error',390);await page.keyboard.press('Escape');results.push({check:'Real unknown-IPN 404 stays in form with entered transaction preserved'});
  await page.goto(base+'/');await settle();
  for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:900});
   const incomplete=page.getByText('Danh sách đơn được phân trang; chưa đủ dữ liệu để tổng hợp theo trạng thái.',{exact:true});
   if(await incomplete.count()){
    assert(await page.locator('.recharts-legend-item-text').count()===0,'Overview rendered a misleading chart from an incomplete booking page');
    await shot('overview',width);results.push({check:'Overview labels incomplete booking distribution instead of rendering a partial chart',width});
    continue;
   }
   const ratios=await page.locator('.recharts-legend-item-text').evaluateAll(labels=>labels.map(label=>{
    const channels=getComputedStyle(label).color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});
    const luminance=channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    return 1.05/(luminance+.05);
   }));
   assert(ratios.length>0&&ratios.every(r=>r>=4.5),'Chart legend text has insufficient contrast');
   await shot('overview',width);results.push({check:'Chart legend text contrast on white card',width,minimumRatio:Math.min(...ratios)});
  }
  await page.setViewportSize({width:390,height:900});
  // Customer account must still be rejected by the unchanged Admin login flow.
  await page.getByRole('button',{name:'Mở điều hướng',exact:true}).click();
  await page.getByRole('dialog',{name:'Điều hướng quản trị',exact:true}).getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await page.waitForURL(u=>u.pathname==='/login');
  assert(await page.evaluate(()=>!localStorage.getItem('auth_token')&&!localStorage.getItem('refresh_token')&&!document.cookie.includes('auth_token=')),'Logout did not clear session');
  results.push({check:'Actual mobile logout clears token/cookie and returns to login'});
  await page.getByLabel('Email hoặc tên đăng nhập',{exact:true}).fill('customer1');await page.getByLabel('Mật khẩu',{exact:true}).fill('123456');
  await page.getByRole('button',{name:'Đăng Nhập',exact:true}).click();await page.getByRole('alert').filter({hasText:'không có quyền'}).waitFor();
  assert(await page.evaluate(()=>!localStorage.getItem('auth_token')),'Customer token entered Admin session');
  results.push({check:'Real Customer login rejected by Admin UI'});
  for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:900});await page.goto('http://localhost:13001');await settle();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Customer home overflows '+width);
   await shot('customer-home',width);results.push({check:'Unchanged Customer homepage responsive/branding smoke',width});
  }
  assert(errors.length===0,'Browser runtime exceptions: '+errors.join('; '));
  assert(unexpectedHttp.length===0,'Unexpected API failures: '+JSON.stringify(unexpectedHttp));
  fs.writeFileSync(`${root}/visual-results.json`,JSON.stringify({status:'PASS',checks:results,consoleExceptions:errors,unexpectedHttp,notes:'External media blocked; read delay/failure cases are explicitly injected, all successful business responses are real.'},null,2));
  console.log('PASS: '+results.length+' visual/responsive/interaction checks');
 }finally{await browser.close();await api.dispose()}
})().catch(error=>{fs.writeFileSync(`${root}/visual-results.json`,JSON.stringify({status:'FAIL',error:error.message},null,2));console.error(error.message);process.exitCode=1});

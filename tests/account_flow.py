import os,uuid
base=os.getenv("RIPPLE_URL","http://127.0.0.1:3000")
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1280,'height':880})
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m:errors.append(m.text) if 'not a valid regular expression' in m.text else None)
 p.goto(base);p.get_by_role('heading',name='Command Centre').wait_for()
 p.get_by_role('button',name='Operator profile').click();p.get_by_role('button',name='Create account').click()
 username='check-'+uuid.uuid4().hex[:9];password=uuid.uuid4().hex
 p.get_by_label('Username').fill(username);p.get_by_label('Password').fill(password);p.get_by_role('button',name='Save workspace').click()
 expect(p.get_by_role('dialog')).not_to_be_visible()
 p.get_by_role('button',name='Operator profile').click()
 expect(p.get_by_role('dialog')).to_contain_text(username)
 p.get_by_role('button',name='Sign out').click();expect(p.get_by_role('dialog')).not_to_be_visible()
 p.get_by_role('button',name='Operator profile').click();p.get_by_role('button',name='Sign in',exact=True).click();p.get_by_label('Username').fill(username);p.get_by_label('Password').fill(password);p.locator('#auth-form .primary').click()
 expect(p.get_by_role('dialog')).not_to_be_visible()
 p.get_by_role('button',name='Operator profile').click();expect(p.get_by_role('dialog')).to_contain_text(username);p.keyboard.press('Escape')
 p.get_by_role('link',name='Reality Studio',exact=True).click()
 p.get_by_role('button',name='Edit environment').click();p.get_by_role('button',name='Add task').click()
 p.get_by_label('Task name').fill('Regression task');p.get_by_role('button',name='Save task').click();expect(p.locator('main')).to_contain_text('Regression task')
 p.get_by_role('button',name='Settings',exact=True).click();p.get_by_role('button',name='Delete…',exact=True).click()
 p.get_by_role('button',name='Delete workspace',exact=True).click()
 expect(p.get_by_role('dialog')).not_to_be_visible()
 p.goto(base+'/api/docs');expect(p.locator('#endpoints')).to_contain_text('/api/v1/auth/login')
 assert not errors,errors
 print('Account registration, logout, login, task creation, deletion and API reference passed.')
 b.close()

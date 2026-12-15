"""Exercise navigation, layout, connectivity, role changes and the API reference."""
import os
import uuid
from playwright.sync_api import expect, sync_playwright

base = os.getenv('RIPPLE_URL','http://127.0.0.1:3000')
views = ['centre','whatif','delivery','studio','data','graph','multiverse','stress','passports','labs','evidence','models',
         'timeline','team','admin','causal','adversarial','swan','algorithms','experiment','reverse']
headers = {'X-Ripple-Client':'workspace'}

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox'])
    context = browser.new_context()
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda response: errors.append(f'{response.status} {response.url}') if response.status >= 500 else None)
    for width in (320,390,768,1440):
        page.set_viewport_size(dict(width=width,height=850))
        for route in views+['today','accuracy','/api/docs','/about.html']:
            page.goto(base+(route if route.startswith('/') else '/#'+route))
            page.locator('h1').first.wait_for()
            if route == 'whatif':
                expect(page.locator('#pulse-status')).to_have_text('Preview ready')
            elif route == 'today':
                page.locator('#today-board .today-tasks').wait_for()
            elif route == 'accuracy':
                page.locator('#accuracy .delivery-stats').wait_for()
            elif route == 'delivery':
                page.locator('#delivery-plan').wait_for()
            elif route in views[9:]:
                page.locator('#lab-content .panel').first.wait_for()
            elif route == '/api/docs':
                page.locator('#endpoints section').first.wait_for()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(route,width)
            assert page.evaluate("""() => {const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size}"""), route

    page.set_viewport_size(dict(width=320,height=850))
    page.goto(base+'/#delivery')
    badge = page.locator('.tracker-view .live-tag')
    expect(badge).to_have_text('Awaiting first checkpoint')
    page.locator('.skip').focus()
    page.keyboard.press('Enter')
    expect(page.locator('main')).to_be_focused()
    assert page.url.endswith('#delivery')
    page.locator('.skip').focus()
    page.keyboard.press('Tab')
    toggle=page.get_by_role('button',name='Open navigation')
    expect(toggle).to_be_focused()
    toggle.click()
    expect(toggle).to_have_attribute('aria-expanded','true')
    expect(page.get_by_role('link',name='Delivery Tracker',exact=True)).to_be_focused()
    page.keyboard.press('Escape')
    expect(toggle).to_be_focused()

    context.set_offline(True)
    expect(page.locator('.status-line')).to_have_text('Offline')
    context.set_offline(False)
    expect(page.locator('.status-line')).to_have_text('System online')
    expect(badge).to_have_text('Awaiting first checkpoint')

    page.goto(base+'/api/docs')
    search=page.get_by_label('Find an endpoint')
    search.fill('tracking')
    page.get_by_label('HTTP method').select_option('put')
    expect(page.locator('#api-count')).to_have_text('1 operation')
    page.locator('#endpoints summary').click()
    expect(page.locator('#endpoints pre')).to_contain_text('X-Ripple-Client')
    expect(page.locator('#endpoints pre')).to_contain_text('request_id')
    expect(page.locator('#endpoints')).to_contain_text('Workspace session cookie')
    search.fill('no-such-operation')
    page.get_by_role('button',name='Clear filters').click()
    schema=context.request.get(base+'/api/v1/openapi.json').json()
    operation_count=sum(len(methods) for methods in schema['paths'].values())
    expect(page.locator('#api-count')).to_have_text(f'{operation_count} operations')

    owner=browser.new_context().request
    env=owner.get(base+'/api/v1/workspace').json()['environments'][0]['id']
    def register(client):
        username='qa-'+uuid.uuid4().hex[:12]
        assert client.post(base+'/api/v1/auth/register',headers=headers,data={'username':username,'password':uuid.uuid4().hex}).ok
        return username
    register(owner)
    viewer=register(context.request)
    members=base+'/api/v1/environments/'+env+'/members'
    assert owner.post(members,headers=headers,data={'username':viewer,'role':'viewer'}).ok
    page.evaluate("(key)=>localStorage.setItem('ripple.environment',key)",env)
    page.goto(base+'/#studio')
    edit=page.get_by_role('button',name='Edit environment')
    expect(edit).to_be_disabled()
    expect(page.locator('main .eyebrow')).to_contain_text('View only')
    assert owner.post(members,headers=headers,data={'username':viewer,'role':'editor'}).ok
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(edit).to_be_enabled()
    assert owner.delete(members+'/'+viewer,headers=headers,data={}).ok
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(page.locator('#toasts')).to_contain_text('Access changed')
    assert page.evaluate("localStorage.getItem('ripple.environment')") != env
    assert not errors,errors
    browser.close()
    print('Verified 25 pages at four widths, keyboard navigation, reconnection, role changes and contract filters.')

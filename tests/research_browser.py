"""Exercise the research workspace on an isolated browser session."""
import os
from playwright.sync_api import sync_playwright,expect
base=os.getenv('RIPPLE_URL','http://127.0.0.1:3000')
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
    p=b.new_page(viewport={'width':1440,'height':950});errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    def visit(key):
        p.goto(base+'/#'+key);p.locator('#lab-content .panel').first.wait_for()
    def close():p.keyboard.press('Escape')
    visit('labs');expect(p.locator('.lab-directory-card')).to_have_count(6)
    for key in ['causal','adversarial','swan','algorithms','experiment']:
        visit(key);p.get_by_role('button',name='Run study',exact=True).click()
        expect(p.locator('dialog .report-top')).to_be_visible(timeout=20000)
        if key=='experiment':
            p.get_by_role('button',name='Save measurement plan').click()
            p.get_by_role('button',name='Record result').first.click()
            p.get_by_label('Evidence source').fill('Timed pilot task')
            p.get_by_role('button',name='Save measurement').click()
            expect(p.locator('#lab-content')).to_contain_text('recorded')
        else:close()
    visit('reverse');p.get_by_role('button',name='Search interventions').click()
    expect(p.locator('dialog')).to_contain_text('candidates tested');close()
    visit('models');p.get_by_role('button',name='Load example history').click()
    expect(p.locator('#evidence-origin')).to_have_value('synthetic')
    p.get_by_role('button',name='Train duration model').click()
    expect(p.locator('dialog')).to_contain_text('Held-out MAE');close()
    visit('evidence');p.get_by_role('button',name='Record outcome').click()
    p.get_by_label('Execution label').fill('Observed test run')
    p.get_by_label('Source',exact=True).fill('Browser validation log')
    p.get_by_label('Compare to passport').select_option(index=1)
    p.get_by_role('button',name='Save execution').click()
    expect(p.locator('#lab-content')).to_contain_text('Observed test run')
    visit('team');p.get_by_label('Note',exact=True).fill('QA plan reviewed.')
    p.get_by_role('button',name='Add note').click()
    expect(p.locator('.decision-note')).to_contain_text('QA plan reviewed.')
    visit('admin');p.get_by_role('button',name='Create key').click()
    p.get_by_label('Integration label').fill('Browser validation')
    p.get_by_role('button',name='Create read-only key').click()
    expect(p.get_by_label('Read-only key',exact=True)).to_be_visible();close()
    for k in ['timeline','labs','models','evidence','admin','algorithms']:
        p.set_viewport_size({'width':390,'height':844});visit(k)
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),k
    assert not errors,errors
    b.close();print('Research browser workflow, six laboratories and mobile layout passed.')

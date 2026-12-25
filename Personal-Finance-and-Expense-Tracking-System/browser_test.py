from playwright.sync_api import sync_playwright
from pathlib import Path
from calendar import monthrange
from datetime import date, timedelta
import os
import json
import re
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROME_EXECUTABLE'),args=['--no-sandbox'])
 t=b.new_page()
 url=Path('index.html').resolve().as_uri()
 def add_recurring(title,amount,kind,category,frequency,start,end=''):
  t.click('#add-recurring')
  t.fill('#recurring-title',title)
  t.fill('#recurring-amount',str(amount))
  t.select_option('#recurring-type',kind)
  t.select_option('#recurring-category',category)
  t.select_option('#recurring-frequency',frequency)
  t.fill('#recurring-start-date',start)
  if end:t.fill('#recurring-end-date',end)
  t.click('#recurring-form button[type="submit"]')
  assert title in t.inner_text('#recurring-list')
 t.goto(url+'#health')
 legacy_date=(date.today().replace(day=1)-timedelta(days=1)).isoformat()
 legacy_month=legacy_date[:7]
 legacy_data={
  'rows':[{'note':'Legacy paycheck','value':40000,'type':'Income','date':legacy_date,'group':'Salary'}],
  'limits':{legacy_month:50000}
 }
 t.evaluate('(value)=>localStorage.setItem("personal-finance-v1",value)',json.dumps(legacy_data))
 assert t.is_visible('#auth-view')
 assert t.locator('#app-shell').is_hidden()
 t.click('a[href="#register"]')
 t.fill('#register-name','Ada Lovelace')
 t.fill('#register-email','ada@example.com')
 t.fill('#register-password','finance123')
 t.fill('#register-confirm','different1')
 t.click('#register-form [type="submit"]')
 assert 'Passwords do not match' in t.inner_text('#register-message')
 t.fill('#register-confirm','finance123')
 t.click('#register-form [type="submit"]')
 t.wait_for_selector('#login-panel:not([hidden])')
 assert 'Registration successful' in t.inner_text('#login-message')
 account_data=t.evaluate("localStorage.getItem('personal-finance-accounts-v1')")
 assert 'finance123' not in account_data
 t.click('a[href="#register"]')
 t.fill('#register-name','Ada Lovelace')
 t.fill('#register-email','ada@example.com')
 t.fill('#register-password','finance123')
 t.fill('#register-confirm','finance123')
 t.click('#register-form [type="submit"]')
 assert 'already exists' in t.inner_text('#register-message')
 t.click('a[href="#login"]')
 t.fill('#login-email','ada@example.com')
 t.fill('#login-password','not-the-password')
 t.click('#login-form [type="submit"]')
 t.get_by_text('Email or password is incorrect.').wait_for()
 assert 'incorrect' in t.inner_text('#login-message')
 assert t.locator('#app-shell').is_hidden()
 t.fill('#login-password','finance123')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 assert t.inner_text('#user-name') == 'Ada Lovelace'
 assert t.evaluate("sessionStorage.getItem('personal-finance-session-v1')") == 'ada@example.com'
 ada_finance_key='personal-finance-v1:ada%40example.com'
 migrated_finance=t.evaluate(f"JSON.parse(localStorage.getItem('{ada_finance_key}'))")
 assert migrated_finance['rows'][0]['note'] == 'Legacy paycheck'
 assert migrated_finance['limits'][legacy_month] == 50000
 assert t.evaluate("localStorage.getItem('personal-finance-v1') !== null")
 t.reload()
 assert t.is_visible('#app-shell')
 assert t.inner_text('#user-name') == 'Ada Lovelace'
 t.goto(url+'#bills')
 assert t.is_visible('#app-shell')
 assert 'Bills & Subscriptions' in t.inner_text('#dashboard-placeholder')
 assert t.inner_text('#user-name') == 'Ada Lovelace'
 t.click('#logout')
 assert t.is_visible('#auth-view')
 assert t.locator('#app-shell').is_hidden()
 t.goto(url+'#health')
 assert t.is_visible('#auth-view')
 assert t.locator('#app-shell').is_hidden()
 t.goto(url+'#reports')
 assert t.is_visible('#auth-view')
 assert t.locator('#app-shell').is_hidden()
 t.click('a[href="#login"]')
 t.fill('#login-email','ada@example.com')
 t.fill('#login-password','finance123')
 t.click('[data-password-target="login-password"]')
 assert t.locator('#login-password').get_attribute('type') == 'text'
 t.click('[data-password-target="login-password"]')
 assert t.locator('#login-password').get_attribute('type') == 'password'
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#savings"]')
 t.wait_for_selector('#dashboard-placeholder .goal-empty')
 assert 'No savings goals yet' in t.inner_text('#dashboard-placeholder')
 t.click('#add-goal')
 t.fill('#goal-target','100')
 t.fill('#goal-saved','0')
 t.fill('#goal-date','2030-01-15')
 t.click('#goal-form button.primary')
 assert 'Goal name is required' in t.inner_text('#goal-form-message')
 t.fill('#goal-name','Invalid goal')
 t.fill('#goal-target','0')
 t.click('#goal-form button.primary')
 assert 'positive target amount' in t.inner_text('#goal-form-message')
 t.fill('#goal-target','100')
 t.fill('#goal-saved','101')
 t.click('#goal-form button.primary')
 assert 'cannot exceed' in t.inner_text('#goal-form-message')
 t.click('[data-close-dialog="goal-editor"]')
 t.click('#add-goal')
 t.fill('#goal-name','Rainy day fund')
 t.fill('#goal-target','1200')
 t.fill('#goal-saved','200')
 t.fill('#goal-date','2030-01-15')
 t.fill('#goal-description','Unexpected expenses')
 t.click('#goal-form button.primary')
 assert 'Rainy day fund' in t.inner_text('#goal-list')
 assert '₹1,000' in t.inner_text('#goal-list')
 t.click('#goal-list button[data-action="contribute"]')
 t.fill('#contribution-amount','0')
 t.click('#contribution-form button.primary')
 assert 'positive' in t.inner_text('#contribution-message')
 t.fill('#contribution-amount','1001')
 t.click('#contribution-form button.primary')
 assert 'cannot exceed' in t.inner_text('#contribution-message')
 t.fill('#contribution-amount','1000')
 t.click('#contribution-form button.primary')
 assert 'Completed' in t.inner_text('#goal-list')
 assert t.locator('#goal-list button[data-action="contribute"]').is_disabled()
 t.click('#add-goal')
 t.fill('#goal-name','Vacation fund')
 t.fill('#goal-target','2000')
 t.fill('#goal-saved','250')
 t.fill('#goal-date','2030-06-01')
 t.fill('#goal-description','Summer trip')
 t.click('#goal-form button.primary')
 t.locator('.goal-card').filter(has_text='Vacation fund').get_by_role('button',name='Edit Vacation fund').click()
 t.fill('#goal-name','Travel fund')
 t.fill('#goal-target','2500')
 t.fill('#goal-saved','250')
 t.click('#goal-form button.primary')
 assert 'Travel fund' in t.inner_text('#goal-list')
 t.on('dialog',lambda x:x.accept())
 t.locator('.goal-card').filter(has_text='Travel fund').get_by_role('button',name='Delete Travel fund').click()
 assert 'Vacation fund' not in t.inner_text('#goal-list')
 assert 'Travel fund' not in t.inner_text('#goal-list')
 t.reload()
 assert 'Rainy day fund' in t.inner_text('#goal-list')
 assert 'Completed' in t.inner_text('#goal-list')
 t.click('#logout')
 t.click('a[href="#register"]')
 t.fill('#register-name','Grace Hopper')
 t.fill('#register-email','grace@example.com')
 t.fill('#register-password','program987')
 t.fill('#register-confirm','program987')
 t.click('#register-form [type="submit"]')
 t.wait_for_selector('#login-panel:not([hidden])')
 t.fill('#login-email','grace@example.com')
 t.fill('#login-password','program987')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#savings"]')
 t.wait_for_selector('#dashboard-placeholder .goal-empty')
 t.click('#logout')
 t.fill('#login-email','ada@example.com')
 t.fill('#login-password','finance123')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#bills"]')
 t.wait_for_selector('#bill-list .bill-empty')
 assert 'No bills or subscriptions yet' in t.inner_text('#bill-list')
 t.click('#add-bill')
 overdue_date=(date.today()-timedelta(days=1))
 t.fill('#bill-name','Power bill')
 t.select_option('#bill-category','Electricity')
 t.fill('#bill-amount','80')
 t.fill('#bill-due-date',overdue_date.isoformat())
 t.select_option('#bill-frequency','Monthly')
 t.click('#bill-form button.primary')
 assert 'Overdue' in t.locator('.bill-card').inner_text()
 assert '1' in t.locator('.bill-summary-card').filter(has_text='Overdue bills').inner_text()
 t.select_option('#bill-status-filter','Overdue')
 assert t.locator('#bill-list .bill-card').count() == 1
 t.select_option('#bill-category-filter','Internet')
 assert 'No bills match' in t.inner_text('#bill-list')
 t.select_option('#bill-category-filter','All')
 t.select_option('#bill-status-filter','All')
 t.fill('#bill-search','power')
 assert t.locator('#bill-list .bill-card').count() == 1
 t.fill('#bill-search','')
 t.click('#bill-list button[data-action="pay"]')
 t.click('#bill-payment-form button.primary')
 assert 'Pending' in t.locator('.bill-card').inner_text()
 next_month=overdue_date.month+1
 next_year=overdue_date.year+(1 if next_month>12 else 0)
 if next_month>12: next_month=1
 next_day=min(overdue_date.day,monthrange(next_year,next_month)[1])
 monthly_next_due=date(next_year,next_month,next_day).isoformat()
 bill_storage_key='personal-finance-bills-v1:ada%40example.com'
 saved_bills=t.evaluate(f"JSON.parse(localStorage.getItem('{bill_storage_key}'))")
 assert saved_bills[0]['dueDate'] == monthly_next_due
 assert len(saved_bills[0]['payments']) == 1
 assert saved_bills[0]['payments'][0]['dueDate'] == overdue_date.isoformat()
 assert saved_bills[0]['payments'][0]['paidDate'] == date.today().isoformat()
 t.click('#bill-list button[data-action="history"]')
 assert t.locator('#bill-history-list li').count() == 1
 assert 'Bill occurrence due' in t.inner_text('#bill-history-list')
 t.click('[data-close-dialog="bill-history-dialog"]')
 assert '₹80' in t.locator('.bill-summary-card').filter(has_text='Paid this month').inner_text()
 yearly_date=(date.today()+timedelta(days=3)).isoformat()
 t.click('#add-bill')
 t.fill('#bill-name','Annual cover')
 t.select_option('#bill-category','Insurance')
 t.fill('#bill-amount','50')
 t.fill('#bill-due-date',yearly_date)
 t.select_option('#bill-frequency','Yearly')
 t.click('#bill-form button.primary')
 assert '1' in t.locator('.bill-summary-card').filter(has_text='Upcoming (7 days)').inner_text()
 t.locator('.bill-card').filter(has_text='Annual cover').get_by_role('button',name='Edit Annual cover').click()
 t.fill('#bill-name','Annual cover revised')
 t.fill('#bill-amount','55')
 t.click('#bill-form button.primary')
 t.locator('.bill-card').filter(has_text='Annual cover revised').get_by_role('button',name='Mark Annual cover revised as paid').click()
 t.click('#bill-payment-form button.primary')
 assert 'Pending' in t.locator('.bill-card').filter(has_text='Annual cover revised').inner_text()
 annual_due_next=date.fromisoformat(yearly_date)
 try:
  annual_due_next=annual_due_next.replace(year=annual_due_next.year+1)
 except ValueError:
  annual_due_next=annual_due_next.replace(year=annual_due_next.year+1,day=28)
 saved_bills=t.evaluate(f"JSON.parse(localStorage.getItem('{bill_storage_key}'))")
 annual_bill=next(bill for bill in saved_bills if bill['name']=='Annual cover revised')
 assert annual_bill['dueDate'] == annual_due_next.isoformat()
 assert len(annual_bill['payments']) == 1
 t.click('#add-bill')
 t.fill('#bill-name','Gym membership')
 t.select_option('#bill-category','Other')
 t.fill('#bill-amount','30')
 t.fill('#bill-due-date',(date.today()+timedelta(days=5)).isoformat())
 t.select_option('#bill-frequency','One-time')
 t.click('#bill-form button.primary')
 t.locator('.bill-card').filter(has_text='Gym membership').get_by_role('button',name='Mark Gym membership as paid').click()
 t.click('#bill-payment-form button.primary')
 gym_card=t.locator('.bill-card').filter(has_text='Gym membership')
 assert 'Paid' in gym_card.inner_text()
 assert gym_card.locator('button[data-action="pay"]').count() == 0
 t.select_option('#bill-status-filter','Paid')
 assert t.locator('#bill-list .bill-card').count() == 1
 t.select_option('#bill-status-filter','Pending')
 assert t.locator('#bill-list .bill-card').count() == 2
 t.select_option('#bill-status-filter','All')
 t.select_option('#bill-category-filter','Insurance')
 assert t.locator('#bill-list .bill-card').count() == 1
 t.select_option('#bill-category-filter','All')
 t.select_option('#bill-sort','descending')
 assert t.locator('#bill-list .bill-card').count() == 3
 t.locator('.bill-card').filter(has_text='Annual cover revised').get_by_role('button',name='Delete Annual cover revised').click()
 assert 'Annual cover revised' not in t.inner_text('#bill-list')
 t.click('#add-bill')
 t.fill('#bill-name','Water arrears')
 t.select_option('#bill-category','Water')
 t.fill('#bill-amount','10')
 t.fill('#bill-due-date',(date.today()-timedelta(days=2)).isoformat())
 t.select_option('#bill-frequency','One-time')
 t.click('#bill-form button.primary')
 t.reload()
 assert 'Power bill' in t.inner_text('#bill-list')
 assert 'Gym membership' in t.inner_text('#bill-list')
 saved_bills=t.evaluate(f"JSON.parse(localStorage.getItem('{bill_storage_key}'))")
 assert len(saved_bills) == 3
 t.click('#logout')
 t.fill('#login-email','grace@example.com')
 t.fill('#login-password','program987')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#bills"]')
 t.wait_for_selector('#bill-list .bill-empty')
 assert 'No bills or subscriptions yet' in t.inner_text('#bill-list')
 t.click('#logout')
 t.fill('#login-email','ada@example.com')
 t.fill('#login-password','finance123')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#bills"]')
 assert 'Power bill' in t.inner_text('#bill-list')
 t.click('a[href="#overview"]')
 t.click('#demo')
 assert t.inner_text('#net')== '₹35,800'
 t.click('#demo')
 t.click('#add')
 t.fill('#note','Tea')
 t.fill('#amount','12.50')
 t.click('#entry .primary')
 t.reload()
 assert 'Tea' in t.inner_text('#list')
 t.click('#list button')
 t.fill('#amount','21')
 t.click('#entry .primary')
 t.click('#limit')
 t.fill('#cap','20')
 t.click('#plan button.primary')
 assert 'over budget' in t.inner_text('#available')
 t.click('#add')
 t.select_option('#kind','Income')
 t.fill('#note','Salary')
 t.fill('#amount','100')
 t.click('#entry .primary')
 t.click('a[href="#health"]')
 health_summary=t.locator('.health-summary')
 assert '₹100' in health_summary.locator('[data-metric="income"]').inner_text()
 assert '₹21' in health_summary.locator('[data-metric="expenses"]').inner_text()
 assert '₹79' in health_summary.locator('[data-metric="net"]').inner_text()
 assert '79.0%' in health_summary.locator('[data-metric="savings-rate"]').inner_text()
 assert '105.0%' in t.locator('.health-budget').inner_text()
 assert 'exceeds' in t.inner_text('.health-warning')
 assert 'Food' in t.inner_text('.health-categories')
 assert 'Financial health score 65 out of 100' in t.locator('.health-score-circle').get_attribute('aria-label')
 assert 'Prioritize 1 overdue bill' in t.inner_text('.health-recommendations')
 assert 'Review spending' in t.inner_text('.health-recommendations')
 assert 'Legacy paycheck' not in t.inner_text('.health-summary')
 assert '₹400' in t.inner_text('.health-trends')
 t.click('a[href="#overview"]')
 t.click('#limit')
 t.fill('#cap','25')
 t.click('#plan button.primary')
 t.click('a[href="#health"]')
 assert '84.0%' in t.locator('.health-budget').inner_text()
 assert 'Budget warning' in t.inner_text('.health-warning')
 assert 'Financial health score 89 out of 100' in t.locator('.health-score-circle').get_attribute('aria-label')
 t.click('a[href="#reports"]')
 assert t.locator('a[href="#reports"]').count() == 1
 report_summary=t.locator('.report-summary')
 assert '₹100' in report_summary.locator('[data-metric="income"]').inner_text()
 assert '₹21' in report_summary.locator('[data-metric="expenses"]').inner_text()
 assert '₹79' in report_summary.locator('[data-metric="net"]').inner_text()
 assert '79.0%' in report_summary.locator('[data-metric="savings-rate"]').inner_text()
 assert 'Tea' in report_summary.locator('[data-metric="highest-expense"]').inner_text()
 assert 'Food' in report_summary.locator('[data-metric="highest-category"]').inner_text()
 assert t.locator('.report-table tbody tr').count() == 2
 t.select_option('#report-sort','amount-desc')
 assert t.locator('.report-table tbody tr:first-child td:nth-child(2)').inner_text() == 'Salary'
 t.select_option('#report-period','Yearly')
 t.select_option('#report-year',str(date.today().year))
 yearly_income=500 if legacy_date[:4] == date.today().isoformat()[:4] else 100
 yearly_summary=t.locator('.report-summary')
 assert f'₹{yearly_income}' in yearly_summary.locator('[data-metric="income"]').inner_text()
 assert '₹21' in yearly_summary.locator('[data-metric="expenses"]').inner_text()
 t.select_option('#report-period','Monthly')
 t.select_option('#report-month',legacy_date[5:7])
 t.select_option('#report-year',legacy_date[:4])
 assert '₹400' in t.locator('.report-summary [data-metric="income"]').inner_text()
 t.select_option('#report-period','Monthly')
 t.select_option('#report-month',date.today().isoformat()[5:7])
 t.select_option('#report-year',str(date.today().year))
 t.select_option('#report-category','Food')
 t.select_option('#report-type','Expense')
 filtered_summary=t.locator('.report-summary')
 assert '₹0' in filtered_summary.locator('[data-metric="income"]').inner_text()
 assert '₹21' in filtered_summary.locator('[data-metric="expenses"]').inner_text()
 assert 'Not available' in filtered_summary.locator('[data-metric="savings-rate"]').inner_text()
 assert t.locator('.report-table tbody tr').count() == 1
 assert t.locator('.report-table tbody tr:first-child td:nth-child(2)').inner_text() == 'Tea'
 with t.expect_download() as d:t.click('#report-export')
 report_csv=d.value.path().read_text(encoding='utf-8-sig')
 assert '"Category filter","Food"' in report_csv
 assert '"Transaction type filter","Expense"' in report_csv
 assert '"Total expenses","₹21"' in report_csv
 assert 'Tea' in report_csv
 assert 'Salary' not in report_csv
 t.select_option('#report-category','All')
 t.select_option('#report-type','All')
 t.select_option('#report-period','Custom range')
 t.fill('#report-start',legacy_date)
 t.fill('#report-end',date.today().isoformat())
 custom_summary=t.locator('.report-summary')
 assert '₹500' in custom_summary.locator('[data-metric="income"]').inner_text()
 assert '₹21' in custom_summary.locator('[data-metric="expenses"]').inner_text()
 assert t.locator('.report-table tbody tr').count() == 3
 t.fill('#report-start',date.today().isoformat())
 t.fill('#report-end',legacy_date)
 assert t.is_visible('#report-error')
 assert t.locator('#report-export').is_disabled()
 t.set_viewport_size({'width':390,'height':844})
 assert t.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 t.set_viewport_size({'width':1280,'height':900})
 t.click('#logout')
 t.fill('#login-email','grace@example.com')
 t.fill('#login-password','program987')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#health"]')
 assert 'Not available' in t.locator('.health-summary').locator('[data-metric="savings-rate"]').inner_text()
 assert 'Insufficient data' in t.inner_text('.health-score-panel')
 assert 'Not set' in t.inner_text('.health-budget')
 assert 'Recommendations will appear' in t.inner_text('.health-recommendations')
 assert 'Legacy paycheck' not in t.inner_text('#dashboard-placeholder')
 t.click('a[href="#reports"]')
 t.select_option('#report-period','Monthly')
 t.select_option('#report-year',str(date.today().year))
 t.select_option('#report-month',str(date.today().month).zfill(2))
 t.select_option('#report-category','All')
 t.select_option('#report-type','All')
 assert '₹0' in t.locator('.report-summary [data-metric="income"]').inner_text()
 assert 'No transactions match the selected report filters.' in t.inner_text('.report-details')
 assert 'Legacy paycheck' not in t.inner_text('#dashboard-placeholder')
 t.click('#logout')
 t.fill('#login-email','ada@example.com')
 t.fill('#login-password','finance123')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#overview"]')
 with t.expect_download() as d:t.click('#csv')
 assert '21.00' in d.value.path().read_text()
 t.fill('#month','2020-02')
 assert 'Tea' not in t.inner_text('#list')
 t.reload()
 t.locator('#list .row').filter(has_text='Tea').get_by_role('button',name='Edit').click()
 t.click('#remove')
 assert 'Tea' not in t.inner_text('#list')

 t.click('a[href="#recurring"]')
 assert t.locator('#recurring-list .recurring-empty').count() == 1
 tomorrow=(date.today()+timedelta(days=1)).isoformat()
 add_recurring('Future subscription','25','Expense','Other','Monthly',tomorrow)
 future_card=t.locator('.recurring-card').filter(has_text='Future subscription')
 assert 'Active' in future_card.inner_text()
 assert 'Next due' in future_card.inner_text()
 future_schedule=next(item for item in t.evaluate(
  "JSON.parse(localStorage.getItem('personal-finance-recurring-v1:ada%40example.com'))")
  if item['title']=='Future subscription')
 assert future_schedule['nextDueDate']==tomorrow
 future_card.get_by_role('button',name='Edit Future subscription').click()
 t.fill('#recurring-title','Future membership')
 t.fill('#recurring-amount','30')
 t.select_option('#recurring-frequency','Weekly')
 t.click('#recurring-form button[type="submit"]')
 future_card=t.locator('.recurring-card').filter(has_text='Future membership')
 assert 'Weekly' in future_card.inner_text()
 future_card.get_by_role('button',name='Pause Future membership').click()
 assert 'Paused' in t.locator('.recurring-summary [data-metric="paused"]').inner_text()
 t.locator('.recurring-card').filter(has_text='Future membership').get_by_role('button',name='Resume Future membership').click()
 assert 'Active' in t.locator('.recurring-card').filter(has_text='Future membership').inner_text()
 t.on('dialog',lambda dialog:dialog.accept())
 t.locator('.recurring-card').filter(has_text='Future membership').get_by_role('button',name='Delete Future membership').click()
 assert 'Future membership' not in t.inner_text('#recurring-list')

 t.click('#add-recurring')
 t.fill('#recurring-title','Invalid range')
 t.fill('#recurring-amount','10')
 t.fill('#recurring-start-date',date.today().isoformat())
 t.fill('#recurring-end-date',(date.today()-timedelta(days=1)).isoformat())
 t.click('#recurring-form button[type="submit"]')
 assert 'End date cannot be before' in t.inner_text('#recurring-form-message')
 t.fill('#recurring-start-date','')
 t.fill('#recurring-end-date','')
 t.click('#recurring-form button[type="submit"]')
 assert 'valid start date' in t.inner_text('#recurring-form-message')
 t.click('[data-close-dialog="recurring-editor"]')

 daily_start=(date.today()-timedelta(days=3)).isoformat()
 today_text=date.today().isoformat()
 add_recurring('Daily stipend','1.25','Income','Salary','Daily',daily_start,today_text)
 daily_schedules=t.evaluate("JSON.parse(localStorage.getItem('personal-finance-recurring-v1:ada%40example.com'))")
 daily_schedule=next(item for item in daily_schedules if item['title']=='Daily stipend')
 finance_data=t.evaluate(f"JSON.parse(localStorage.getItem('{ada_finance_key}'))")
 daily_rows=[row for row in finance_data['rows'] if row.get('recurringTransactionId')==daily_schedule['id']]
 assert [row['date'] for row in daily_rows] == [
  (date.today()-timedelta(days=3)).isoformat(),
  (date.today()-timedelta(days=2)).isoformat(),
  (date.today()-timedelta(days=1)).isoformat(),
  today_text
 ]
 assert len({row['occurrenceId'] for row in daily_rows}) == 4
 assert daily_schedule['nextDueDate'] is None

 weekly_start=(date.today()-timedelta(days=15)).isoformat()
 add_recurring('Weekly groceries','2','Expense','Food','Weekly',weekly_start)
 monthly_start=date(date.today().year-1,1,31)
 add_recurring('Month-end rent','450','Expense','Housing','Monthly',monthly_start.isoformat())
 leap_year=date.today().year
 while True:
  try:
   leap_start=date(leap_year,2,29)
  except ValueError:
   leap_year-=1
   continue
  if leap_start <= date.today():break
  leap_year-=1
 add_recurring('Leap-day income','5','Income','Interest','Yearly',leap_start.isoformat())

 recurring_key='personal-finance-recurring-v1:ada%40example.com'
 daily_id=daily_schedule['id']
 schedules=t.evaluate(f"JSON.parse(localStorage.getItem('{recurring_key}'))")
 weekly_schedule=next(item for item in schedules if item['title']=='Weekly groceries')
 monthly_schedule=next(item for item in schedules if item['title']=='Month-end rent')
 yearly_schedule=next(item for item in schedules if item['title']=='Leap-day income')
 finance_data=t.evaluate(f"JSON.parse(localStorage.getItem('{ada_finance_key}'))")
 def dates_for(schedule_id):
  return sorted(row['date'] for row in finance_data['rows']
   if row.get('recurringTransactionId')==schedule_id)
 assert dates_for(weekly_schedule['id']) == [
  (date.today()-timedelta(days=15)).isoformat(),
  (date.today()-timedelta(days=8)).isoformat(),
  (date.today()-timedelta(days=1)).isoformat()
 ]
 expected_monthly=[]
 month_index=monthly_start.year*12+monthly_start.month-1
 while True:
  year=month_index//12
  month=month_index%12+1
  occurrence=date(year,month,min(31,monthrange(year,month)[1]))
  if occurrence>date.today():break
  expected_monthly.append(occurrence.isoformat())
  month_index+=1
 assert dates_for(monthly_schedule['id']) == expected_monthly
 expected_yearly=[]
 for year in range(leap_start.year,date.today().year+1):
  occurrence=date(year,2,min(29,monthrange(year,2)[1]))
  if occurrence<=date.today():expected_yearly.append(occurrence.isoformat())
 assert dates_for(yearly_schedule['id']) == expected_yearly
 assert all(row['date'] <= today_text for row in finance_data['rows']
  if row.get('recurringTransactionId'))
 original_generated=len([row for row in finance_data['rows'] if row.get('occurrenceId')])
 t.reload()
 t.wait_for_selector('#recurring-list')
 finance_after_reload=t.evaluate(f"JSON.parse(localStorage.getItem('{ada_finance_key}'))")
 assert len([row for row in finance_after_reload['rows'] if row.get('occurrenceId')]) == original_generated
 occurrence_ids=[row['occurrenceId'] for row in finance_after_reload['rows'] if row.get('occurrenceId')]
 assert len(occurrence_ids)==len(set(occurrence_ids))

 t.click('a[href="#reports"]')
 t.select_option('#report-period','Monthly')
 t.select_option('#report-year',str(date.today().year))
 t.select_option('#report-month',str(date.today().month).zfill(2))
 t.select_option('#report-category','All')
 t.select_option('#report-type','All')
 assert 'Daily stipend' in t.inner_text('.report-table')
 t.click('a[href="#recurring"]')
 assert 'Daily stipend' in t.inner_text('#recurring-list')
 assert int(t.locator('.recurring-summary [data-metric="active"]').inner_text()) >= 3

 t.click('#logout')
 t.fill('#login-email','grace@example.com')
 t.fill('#login-password','program987')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#recurring"]')
 assert t.locator('#recurring-list .recurring-empty').count() == 1
 assert 'Daily stipend' not in t.inner_text('#dashboard-placeholder')

 t.click('#logout')
 t.fill('#login-email','ada@example.com')
 t.fill('#login-password','finance123')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 current_month=date.today().isoformat()[:7]
 t.click('a[href="#overview"]')
 t.fill('#month',current_month)
 t.click('#limit')
 t.fill('#cap','0')
 t.click('#plan button.primary')
 assert t.locator('#budget-alerts-overview').is_hidden()
 notification_key='personal-finance-notifications-v1:ada%40example.com'
 zero_budget_notifications=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}')).notifications")
 assert len(zero_budget_notifications)==4

 t.click('a[href="#notifications"]')
 initial_notifications=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}'))")
 overall_thresholds=sorted(notification['threshold'] for notification in initial_notifications['notifications']
  if notification['period']==current_month and notification['scope']=='monthly')
 assert overall_thresholds == [50,75,90,100]
 assert t.locator('#notification-count').inner_text() == '4'
 assert t.locator('.notification-card').count() == 4
 t.fill('#budget-threshold-reminder','80')
 t.fill('#budget-threshold-warning','70')
 t.fill('#budget-threshold-critical','90')
 t.click('#notification-preferences-form button[type="submit"]')
 assert 'in increasing order' in t.inner_text('#notification-preferences-message')
 t.locator('.notification-card').first.get_by_role('button',name='Mark as read').click()
 assert t.locator('#notification-count').inner_text() == '3'
 t.select_option('#notification-filter','Read')
 assert t.locator('.notification-card').count() == 1
 t.click('#mark-all-notifications')
 assert t.locator('#notification-count').is_hidden()
 assert t.locator('.notification-card').count() == 4
 t.locator('.notification-card').first.get_by_role('button',name=re.compile('Delete notification')).click()
 assert t.locator('.notification-card').count() == 3

 t.locator('#budget-alerts-enabled').uncheck()
 t.locator('#category-alerts-enabled').uncheck()
 t.fill('#budget-threshold-reminder','40')
 t.fill('#budget-threshold-warning','70')
 t.fill('#budget-threshold-critical','95')
 t.click('#notification-preferences-form button[type="submit"]')
 t.click('a[href="#notifications"]')
 t.fill('#category-budget-month',current_month)
 t.select_option('#category-budget-category','Transport')
 t.fill('#category-budget-amount','10')
 t.click('#category-budget-form button[type="submit"]')
 disabled_count=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}')).notifications.length")
 assert disabled_count == 3
 t.click('a[href="#overview"]')
 t.click('#add')
 t.fill('#note','Transport test')
 t.fill('#amount','30')
 t.select_option('#kind','Expense')
 t.select_option('#category','Transport')
 t.fill('#day',date.today().isoformat())
 t.click('#entry .primary')
 no_alert_count=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}')).notifications.length")
 assert no_alert_count == disabled_count
 t.click('a[href="#notifications"]')
 t.locator('#budget-alerts-enabled').check()
 t.locator('#category-alerts-enabled').uncheck()
 t.locator('#severity-reminder').uncheck()
 t.locator('#severity-warning').uncheck()
 t.locator('#severity-critical').check()
 t.locator('#severity-exceeded').check()
 t.click('#notification-preferences-form button[type="submit"]')
 category_disabled_count=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}')).notifications.length")
 assert category_disabled_count == disabled_count
 t.click('a[href="#notifications"]')
 t.locator('#category-alerts-enabled').check()
 t.click('#notification-preferences-form button[type="submit"]')
 alert_state=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}'))")
 transport_alerts=[item for item in alert_state['notifications'] if item['scope']=='category:Transport']
 assert sorted(item['threshold'] for item in transport_alerts)==[95,100]
 assert {item['severity'] for item in transport_alerts}=={'critical','exceeded'}
 assert t.locator('#notification-count').inner_text() == '2'

 t.reload()
 t.wait_for_selector('#notification-list')
 persisted_notifications=t.evaluate(f"JSON.parse(localStorage.getItem('{notification_key}')).notifications")
 assert len(persisted_notifications)==category_disabled_count+2
 assert t.locator('#notification-count').inner_text() == '2'
 t.click('a[href="#overview"]')
 assert 'Transport budget' in t.inner_text('#budget-alerts-overview')
 t.click('a[href="#health"]')
 assert 'Transport budget' in t.inner_text('.health-budget-alerts')
 t.click('a[href="#overview"]')
 t.locator('#list .row').filter(has_text='Transport test').get_by_role('button',name='Edit').click()
 t.click('#remove')
 assert 'Transport budget' not in t.inner_text('#budget-alerts-overview')

 t.click('#logout')
 t.fill('#login-email','grace@example.com')
 t.fill('#login-password','program987')
 t.click('#login-form [type="submit"]')
 t.wait_for_selector('#app-shell:not([hidden])')
 t.click('a[href="#notifications"]')
 grace_notifications=t.evaluate("localStorage.getItem('personal-finance-notifications-v1:grace%40example.com')")
 assert grace_notifications is None
 assert t.locator('#notification-count').is_hidden()
 print('passed')

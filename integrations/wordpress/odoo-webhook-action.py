# Odoo Studio → CRM Lead → Webhook → Execute Code (not standalone Python).
# Create a technical demo lead named GUO-WEBHOOK-ANCHOR-DEMO.
# Target Record: model.search([('name', '=', 'GUO-WEBHOOK-ANCHOR-DEMO')], limit=1)
# Enable Log Calls for synthetic data only. Keep generated webhook URL secret.
title = str(payload.get('name') or '')[:200]
email = str(payload.get('email_from') or '').strip().lower()
contact = str(payload.get('contact_name') or '')[:100]
phone = str(payload.get('phone') or '')[:30]
description = str(payload.get('description') or '')[:4000]
if not title.startswith('GUO-WP-') or not email.endswith('@example.com') or not contact or not phone or not description:
    raise UserError('GUO: payload demo khong hop le')
partner = env['res.partner'].search([('email', '=ilike', email)], limit=2)
if len(partner) != 1 or partner.id != payload.get('partner_id'):
    raise UserError('GUO: khong khop contact demo')
team = env['crm.team'].browse(1).exists()
source = env['utm.source'].search([('name', '=', 'Website WordPress')], limit=1)
if not team or not source:
    raise UserError('GUO: thieu sales team hoac source')
if not env['crm.lead'].search([('name', '=', title)], limit=1):
    env['crm.lead'].create({'name': title, 'contact_name': contact, 'email_from': email, 'phone': phone, 'description': description, 'partner_id': partner.id, 'team_id': team.id, 'user_id': team.user_id.id or False, 'source_id': source.id, 'type': 'lead'})

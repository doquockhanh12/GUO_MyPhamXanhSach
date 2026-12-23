# Odoo Studio / crm.lead / On creation / Name starts with [GUO-
# Replace the example team ID if the receiving sales team differs in your installation.
for lead in records:
    title = lead.name or ''
    if title.startswith('[GUO-') and title[21:] in ('] Yêu cầu tư vấn', '] Đặt hàng chờ xác nhận'):
        if not lead.user_id or lead.user_id.share:
            team = env['crm.team'].browse(1).exists()
            if team and team.active and team.user_id and team.user_id.active and not team.user_id.share:
                lead.write({'team_id': team.id, 'user_id': team.user_id.id})

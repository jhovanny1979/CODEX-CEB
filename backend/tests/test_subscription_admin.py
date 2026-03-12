def test_subscription_and_admin_approve(client, auth_headers, admin_headers):
    plans = client.get('/api/v1/me/plans', headers=auth_headers)
    assert plans.status_code == 200
    assert len(plans.json()) >= 1

    plan = plans.json()[0]
    submit = client.post(
        '/api/v1/me/subscriptions/upgrade',
        json={'plan_id': plan['id'], 'payment_method': 'Nequi', 'notes': 'Pago test'},
        headers=auth_headers,
    )
    assert submit.status_code == 200
    receipt_id = submit.json()['id']

    pending = client.get('/api/v1/admin/receipts?status_filter=pending', headers=admin_headers)
    assert pending.status_code == 200
    assert any(r['id'] == receipt_id for r in pending.json())

    approve = client.post(f'/api/v1/admin/receipts/{receipt_id}/approve', headers=admin_headers)
    assert approve.status_code == 200

    dash = client.get('/api/v1/admin/dashboard', headers=admin_headers)
    assert dash.status_code == 200
    assert 'active_subscriptions' in dash.json()
def test_admin_create_user_and_login_alias(client, admin_headers, auth_headers):
    create = client.post(
        '/api/v1/admin/users',
        json={
            'email': 'nuevo.admin@test.com',
            'full_name': 'Nuevo Admin',
            'password': 'AdminNueva123!',
        },
        headers=admin_headers,
    )
    assert create.status_code == 200
    assert create.json()['role'] == 'admin'

    login_alias = client.post(
        '/api/v1/admin/login',
        json={'identifier': 'nuevo.admin', 'password': 'AdminNueva123!'},
    )
    assert login_alias.status_code == 200
    assert login_alias.json()['user']['email'] == 'nuevo.admin@test.com'

    forbidden = client.post(
        '/api/v1/admin/users',
        json={
            'email': 'otro.admin@test.com',
            'full_name': 'Otro Admin',
            'password': 'AdminNueva123!',
        },
        headers=auth_headers,
    )
    assert forbidden.status_code == 403

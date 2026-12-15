"""Describe the session and header checks performed by the HTTP middleware."""

def document_access(app):
    default_openapi = app.openapi

    def openapi():
        if app.openapi_schema:
            return app.openapi_schema
        spec = default_openapi()
        schemes = spec['components'].setdefault('securitySchemes', {})
        schemes['workspaceSession'] = dict(type='apiKey', **{'in':'cookie'}, name='ripple_session',
                                          description='Visit GET /api/v1/workspace to start a session.')
        schemes['integrationKey'] = dict(type='http', scheme='bearer')
        anonymous = {('get','/api/v1/workspace'), ('post','/api/v1/auth/login'), ('post','/api/v1/auth/logout')}
        for path, methods in spec['paths'].items():
            for method, operation in methods.items():
                if path == '/api/v1/integration/model':
                    operation['security'] = [{'integrationKey': []}]
                elif path.startswith('/api/v1/') and (method,path) not in anonymous:
                    operation['security'] = [{'workspaceSession': []}]
                if method in ('post','put','delete'):
                    operation.setdefault('parameters', []).append({
                        'in': 'header', 'name': 'X-Ripple-Client', 'required': True,
                        'schema': {'type': 'string', 'enum': ['workspace']},
                        'description': 'Send workspace as the value for write requests.'
                    })
        return spec

    app.openapi = openapi

import {test, expect} from '@playwright/test';

test.describe('Megamenu-API ', () => {
    
    const headers = {
        'Content-Type': 'application/json',
        'X-ENVIAFLORES-PLATFORM-NAME': 'DESKTOP',
        'X-ENVIAFLORES-LANGUAGE': 'es_MX',
        'X-ENVIAFLORES-STORE-ID': '2',
        'X-ENVIAFLORES-CITY-ID': '14980'
    };
    test('MM01 - Obtener megamenu exitosamente', async ({request}) => {
                const response = await request.get('/v1/web/megamenu', {headers}); 

                expect(response.status()).toBe(200);

                const body = await response.json();
                console.log(body);

                expect(body).toHaveProperty('count');
                expect(body).toHaveProperty('items');
               
            });
    test('MM02 - Validación estructura raíz', async ({request}) => {
        const response = await request.get('/v1/web/megamenu', {headers});
        const body = await response.json();

        expect(body).toHaveProperty('count'); //Valida que la respuesta tenga la propiedad count
        expect(body).toHaveProperty('items');//Valida que la respuesta tenga la propiedad items

        expect(typeof body.count).toBe('number'); //Valida que count sea un número
        expect(Array.isArray(body.items)).toBe(true); //Valida que items sea un array
    });
    test('MM03 - Validación estructura de items', async ({request}) => {

        const response = await request.get('/v1/web/megamenu', {headers});
        const body = await response.json();

        const items = body.items[0]; //Toma el primer item del array para validar su estructura

        expect(items).toHaveProperty('megamenu_category_id'); //Valida que el item tenga la propiedad id
        expect(items).toHaveProperty('category_id'); //Valida que el item tenga la propiedad category_id
        expect(items).toHaveProperty('name'); //Valida que el item tenga la propiedad name
        expect(items).toHaveProperty('destination');
        expect(items).toHaveProperty('options');
        expect(items).toHaveProperty('children');
    });
    test('MM05 - Validacion destinatiom', async ({request}) => {
        const response = await request.get('/v1/web/megamenu', {headers});
        const body = await response.json();

        const destination = body.items[0].destination; //Toma el primer item del array para validar su estructura

        expect(destination).toHaveProperty('type');
        expect(destination).toHaveProperty('content');

    });
    test('MM06 - Validacion banners', async ({request}) => {
        const response = await request.get('/v1/web/megamenu', {headers});
        const body = await response.json();

        const banners = body.items[0].options.banners;

        expect(banners).toHaveProperty('count');
        expect(banners).toHaveProperty('items');
    });
    test('MM07 - Validacion children', async ({request}) => {
        const response = await request.get('/v1/web/megamenu', {headers});
        const body = await response.json();

        const children = body.items[0].children;

        expect(children).toHaveProperty('count');
        expect(children).toHaveProperty('items');

    });


  });


  
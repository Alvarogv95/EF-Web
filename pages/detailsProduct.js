//Reusable for any flow
//Product details page

class DetailsProducto {
    constructor(page) {
        this.page = page;

        //Product information
        this.secondaryImage = page.locator(".v-slide-group__content"); //image left
        this.MainImage = page.locator(".v-window-item.v-window-item--active.v-carousel-item .base-image") // image main
        this.buttonImage = page.locator(".v-window__controls .v-icon.notranslate.v-theme--enviafloresTheme.v-icon--size-default"); //image button main
        this.skuProduct = page.locator(".body-2-regular.text-black-secondary"); //sku of product
        this.nameProduct = page.locator(".d-flex.justify-space-between.align-center .title-xs-semibold.text-ellipsis.text-black-primary") //name product
        this.priceProduct = page.locator(".currency__integer"); //price product
        this.descriptionProduct = page.locator(".v-btn.v-theme--enviafloresTheme.v-btn--density-default.v-btn--size-large.v-btn--variant-text.text-none.body-1-regular.px-0.text-decoration-underline .v-btn__content"); // link  description
        this.sendTittle = page.locator(".body-1-semibold.lg--title-xs-semibold.text-black-primary").first(); //tittle "Enviar a:"
        this.shareProduct = page.getByRole('button', { name: 'Compartir' }); //share button

        this.barDivide = page.locator(".v-divider.v-theme--enviafloresTheme.my-4"); //bar divide
        this.stateCity = page.locator(".v-col-md-6.v-col-12.d-flex.align-center.pa-0.pr-md-1"); //selector state and city
        this.selectDate = page.locator(".h-100.w-100.px-2.position-absolute.d-flex.align-center.ga-2"); //selector date
        this.DeliveryInformation = page.locator(".v-row.v-row--no-gutters.px-3"); //text "Podrás elegir el horario de entrega al pagar."
        this.buttonAdd = page.locator(".v-btn.v-theme--enviafloresTheme.bg-primary.v-btn--density-default.v-btn--rounded.v-btn--size-default.v-btn--variant-flat.text-none.body-1-regular.d-flex.w-100"); //button add

        this.descriptionTittle = page.locator(".body-1-semibold.lg--title-xs-semibold.text-black-primary").nth(1); //tittle "Descripcion"
        this.descriptionTextProduct = page.locator(".caption-regular.lg--body-2-regular.text-ellipsis-double"); //description texto
        this.linkDetails = page.locator(".cursor-pointer.body-2-regular.cursor-pointer.text-primary.d-none.d-md-block"); //link "ver detalles"

        this.iconoStar = page.locator(".d-flex.flex-row.ga-1 div img").first();
        this.linkPromiseQuality = page.locator(".caption-regular.d-flex.flex-column.ga-4 .cursor-pointer.text-primary").first();
        //this.textPromiseQuality = page.locator("");
        this.iconoShipping = page.locator(".d-flex.flex-row.ga-1 div img").nth(1);
        this.linkShippingpolicy = page.locator(".caption-regular.d-flex.flex-column.ga-4 .cursor-pointer.text-primary").nth(0);
        //this.textShippingpolicy = page.locator("");
        this.iconoReturn = page.locator(".d-flex.flex-row.ga-1 div img").nth(2);
        this.linkSubstitutionpolicy = page.locator(".caption-regular.d-flex.flex-column.ga-4 .cursor-pointer.text-primary").nth(1);
        //this.textSubstitutionpolicy = page.locator("");
    } //end constructor

    async validateElementsVisible() {
        // Product images
        await expect(this.secondaryImage, 'The secondary image (left slider) is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.MainImage, 'The main product image is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.buttonImage, 'The carousel navigation button is not visible').toBeVisible({ timeout: 3000 });

        // Basic product info
        await expect(this.skuProduct, 'The SKU product is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.nameProduct, 'The product name is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.priceProduct, 'The product price is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.descriptionProduct, 'The product description link is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.sendTittle, 'The title "Enviar a:" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.shareProduct, 'The share product button is not visible').toBeVisible({ timeout: 3000 });

        // Divider
        await expect(this.barDivide, 'The divider bar is not visible').toBeVisible({ timeout: 3000 });

        // Delivery section
        await expect(this.stateCity, 'The state and city selector is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.selectDate, 'The date selector is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.DeliveryInformation, 'The delivery information text is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.buttonAdd, 'The "Add" button is not visible').toBeVisible({ timeout: 3000 });

        // Description section
        await expect(this.descriptionTittle, 'The "Description" title is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.descriptionTextProduct, 'The product description text is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.linkDetails, 'The "Ver detalles" link is not visible').toBeVisible({ timeout: 3000 });

        // Policies / Quality section
        await expect(this.iconoStar, 'The quality promise icon is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.linkPromiseQuality, 'The quality promise link is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.iconoShipping, 'The shipping icon is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.linkShippingpolicy, 'The shipping policy link is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.iconoReturn, 'The substitution policy icon is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.linkSubstitutionpolicy, 'The substitution policy link is not visible').toBeVisible({ timeout: 3000 });
    } //end validations
} //end class
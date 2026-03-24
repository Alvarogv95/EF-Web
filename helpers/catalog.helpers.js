// helpers de catalogo de productos
const { expect } = require('@playwright/test');

async function getAddButton(page, index) {
    const addButtonByTestId = page.getByTestId('add-to-cart-icon').nth(index)
    const hasTestId = (await addButtonByTestId.count().catch(() => 0)) > 0

    return hasTestId
        ? addButtonByTestId
        : page.locator('.d-flex.flex-row.align-center.justify-center.title-m-regular.h-100').nth(index)
}

async function addProductToCart(page, index) {
    const productCardImage = page.locator('.v-img__img.v-img__img--cover:not(.v-img__img--preload)').nth(index)
    const addButton = await getAddButton(page, index)

    // El CTA usa test-id cuando el sitio lo expone; mantenemos fallback por si el atributo no renderiza.
    await productCardImage.scrollIntoViewIfNeeded()
    await productCardImage.hover()
    await expect(addButton, 'The "Add to cart" button is not visible on hover').toBeVisible({ timeout: 4000 })
    await addButton.click()

    console.log('Product hover and click completed')
}

async function addFirstProductToCart(page) {
    await addProductToCart(page, 0)
} // end async function

async function addSecondProductToCart(page){
    await addProductToCart(page, 1)
}

module.exports = {
    addFirstProductToCart,
    addSecondProductToCart
} // end module exports

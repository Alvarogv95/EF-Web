// helpers de catalogo de productos
const { expect } = require('@playwright/test');

async function addFirstProductToCart(page) {

    // card product catalog
    const firstProduct = page.locator('.v-img__img.v-img__img--cover').first()
    const addButton = page.locator('.d-flex.flex-row.align-center.justify-center.title-m-regular.h-100').first()
    await firstProduct.hover()

    await expect(addButton, 'The "Add to cart" button is not visible on hover').toBeVisible({ timeout: 3000 })
    await addButton.click()

    console.log('Product hover and click completed')
} // end async function

async function addSecondProductToCart(page){
    const secondProduct = page.locator('.v-img__img.v-img__img--cover').nth(1)
    const addButton = page.locator('.d-flex.flex-row.align-center.justify-center.title-m-regular.h-100').nth(1)
    await secondProduct.hover()

    await expect(addButton, 'The "Add to cart" button is not visible on hover').toBeVisible({ timeout: 4000 })
    await addButton.click()

    console.log('Product hover and click completed')
}

module.exports = {
    addFirstProductToCart,
    addSecondProductToCart
} // end module exports
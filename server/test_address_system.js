const assert = require('assert');
const { createAuthToken, verifyAuthToken, requireAuth } = require('./utils/authToken');
const Address = require('./models/Address');
const Order = require('./models/Order');

async function runTests() {
    let passed = 0;
    const test = (name, fn) => {
        fn();
        passed++;
        console.log(`✅ PASS: ${name}`);
    };

    // 1. Auth token creation & verification
    test('Auth token signs and verifies valid user payload', () => {
        const fakeUser = { _id: '507f1f77bcf86cd799439011', username: 'alice', role: 'user' };
        const token = createAuthToken(fakeUser);
        const decoded = verifyAuthToken(token);
        assert.ok(decoded, 'Token should verify');
        assert.strictEqual(decoded.uid, fakeUser._id);
        assert.strictEqual(decoded.username, 'alice');
    });

    // 2. Tampered token rejected
    test('Tampered auth token is rejected', () => {
        const fakeUser = { _id: '507f1f77bcf86cd799439011', username: 'alice', role: 'user' };
        const token = createAuthToken(fakeUser);
        const [payload, sig] = token.split('.');
        const tampered = `${Buffer.from(JSON.stringify({ uid: 'other-user', exp: Date.now() + 100000 })).toString('base64url')}.${sig}`;
        assert.strictEqual(verifyAuthToken(tampered), null, 'Tampered token must fail verification');
    });

    // 3. requireAuth middleware blocks missing token
    test('requireAuth middleware blocks unauthenticated requests with 401', () => {
        let statusCode = null;
        let jsonBody = null;
        let nextCalled = false;
        requireAuth(
            { headers: {} },
            { status: (c) => { statusCode = c; return { json: (b) => { jsonBody = b; } }; } },
            () => { nextCalled = true; }
        );
        assert.strictEqual(statusCode, 401);
        assert.strictEqual(nextCalled, false);
        assert.strictEqual(jsonBody.success, false);
    });

    // 4. Address schema formats address properly & supports Home/Work/Other
    test('Address schema formats full address and supports Home/Work/Other', () => {
        const home = new Address({
            userId: '507f1f77bcf86cd799439011',
            fullName: 'Alice Kumar',
            mobileNumber: '9876543210',
            houseFlatBuilding: 'Flat 302, Sai Residency',
            areaStreetLocality: 'Madhapur Main Road',
            landmark: 'Metro Station',
            city: 'Hyderabad',
            state: 'Telangana',
            pincode: '500081',
            addressType: 'Home',
            deliveryInstructions: 'Call on arrival',
            isDefault: true
        });
        assert.strictEqual(home.validateSync(), undefined, 'Home address should be valid');
        const formatted = home.formatAddress();
        assert.ok(formatted.includes('Flat 302, Sai Residency'));
        assert.ok(formatted.includes('Near Metro Station'));
        assert.ok(formatted.includes('Hyderabad'));
        assert.ok(formatted.includes('500081'));
    });

    // 5. Invalid addressType rejected by Mongoose enum
    test('Address schema rejects invalid addressType enum', () => {
        const bad = new Address({
            userId: '507f1f77bcf86cd799439011',
            fullName: 'Alice',
            mobileNumber: '9876543210',
            houseFlatBuilding: '12A',
            areaStreetLocality: 'Street',
            city: 'City',
            state: 'State',
            pincode: '500001',
            addressType: 'Vacation'
        });
        const err = bad.validateSync();
        assert.ok(err && err.errors.addressType, 'Invalid addressType must fail validation');
    });

    // 6. Order addressSnapshot stores immutable copy independent of saved Address changes
    test('Order stores independent addressSnapshot unaffected by later address edits', () => {
        const saved = {
            _id: 'addr1',
            fullName: 'Alice Kumar',
            mobileNumber: '9876543210',
            houseFlatBuilding: 'Flat 302',
            areaStreetLocality: 'Madhapur',
            landmark: 'Metro',
            city: 'Hyderabad',
            state: 'Telangana',
            pincode: '500081',
            addressType: 'Home',
            deliveryInstructions: 'Ring bell',
            formattedAddress: 'Flat 302, Madhapur, Near Metro, Hyderabad, Telangana - 500081'
        };

        const order = new Order({
            userName: 'alice',
            items: [{ name: 'Burger', price: '100', quantity: 1 }],
            totalAmount: 134,
            address: saved.formattedAddress,
            addressSnapshot: { ...saved, addressId: saved._id },
            paymentMethod: 'cod'
        });

        // Mutate original saved address
        saved.houseFlatBuilding = 'Flat 999';
        saved.formattedAddress = 'Flat 999, Gachibowli, Hyderabad, Telangana - 500032';

        // Order snapshot must remain unchanged
        assert.strictEqual(order.addressSnapshot.houseFlatBuilding, 'Flat 302');
        assert.ok(order.address.includes('Flat 302'));
    });

    // 7. Confirm API routes file loads cleanly without syntax/runtime errors
    test('addressRoutes router exports Express router', () => {
        const router = require('./routes/addressRoutes');
        assert.strictEqual(typeof router, 'function');
        assert.ok(Array.isArray(router.stack) && router.stack.length >= 5);
    });

    console.log(`\n🎉 All ${passed} Saved Addresses verification checks passed!`);
}

runTests().catch((err) => {
    console.error('❌ Test failed:', err);
    process.exit(1);
});

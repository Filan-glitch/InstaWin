import { describe, expect, it } from 'vitest';
import { erkenneGeraet } from './installation.svelte';

const UA = {
	iphone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1',
	ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
	android:
		'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
	instagram:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 412.0.0.0 (iPhone16,2; iOS 19_1; de_DE)',
	desktop:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
};

describe('erkenneGeraet', () => {
	it('erkennt iPhone und Android', () => {
		expect(erkenneGeraet(UA.iphone, 5)).toEqual({ plattform: 'ios', inAppBrowser: false });
		expect(erkenneGeraet(UA.android, 5)).toEqual({ plattform: 'android', inAppBrowser: false });
	});

	it('erkennt iPads, die sich als Mac ausgeben, am Touchscreen', () => {
		expect(erkenneGeraet(UA.ipad, 5).plattform).toBe('ios');
		expect(erkenneGeraet(UA.ipad, 0).plattform).toBe('andere');
	});

	it('erkennt den Browser in der Instagram-App', () => {
		expect(erkenneGeraet(UA.instagram, 5)).toEqual({ plattform: 'ios', inAppBrowser: true });
	});

	it('Computer sind „andere“', () => {
		expect(erkenneGeraet(UA.desktop)).toEqual({ plattform: 'andere', inAppBrowser: false });
	});
});

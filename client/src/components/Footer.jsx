import React from 'react';
import { FaInstagram, FaFacebookF, FaTwitter, FaYoutube } from 'react-icons/fa';

const Footer = ({ setView }) => {
    const navigate = (viewName) => {
        if (setView) {
            setView(viewName);
        }
    };

    return (
        <footer className="fe-site-footer" id="contact">
            <div className="fe-footer-grid">
                <div>
                    <h3 className="fe-footer-brand-name">
                        Food<span>Express</span>
                    </h3>
                    <p className="fe-footer-brand-desc">
                        Freshly prepared meals from your favorite kitchens, delivered hot and fast straight to your doorstep.
                    </p>
                    <div className="fe-footer-socials" aria-label="Social media links">
                        <a href="https://instagram.com" target="_blank" rel="noreferrer" className="fe-footer-social-link" aria-label="Instagram">
                            <FaInstagram />
                        </a>
                        <a href="https://facebook.com" target="_blank" rel="noreferrer" className="fe-footer-social-link" aria-label="Facebook">
                            <FaFacebookF />
                        </a>
                        <a href="https://twitter.com" target="_blank" rel="noreferrer" className="fe-footer-social-link" aria-label="Twitter">
                            <FaTwitter />
                        </a>
                        <a href="https://youtube.com" target="_blank" rel="noreferrer" className="fe-footer-social-link" aria-label="YouTube">
                            <FaYoutube />
                        </a>
                    </div>
                </div>

                <div className="fe-footer-col">
                    <h4>Company</h4>
                    <ul>
                        <li><button type="button" onClick={() => navigate('company')}>About Us</button></li>
                        <li><button type="button" onClick={() => navigate('company')}>Our Story</button></li>
                        <li><button type="button" onClick={() => navigate('offers')}>Exclusive Offers</button></li>
                        <li><button type="button" onClick={() => navigate('support')}>Contact</button></li>
                    </ul>
                </div>

                <div className="fe-footer-col">
                    <h4>Help &amp; Support</h4>
                    <ul>
                        <li><button type="button" onClick={() => navigate('support')}>Help &amp; Support</button></li>
                        <li><button type="button" onClick={() => navigate('my-orders')}>Track Your Order</button></li>
                        <li><button type="button" onClick={() => navigate('cart')}>View Cart</button></li>
                        <li><a href="mailto:support@foodexpress.app">support@foodexpress.app</a></li>
                    </ul>
                </div>

                <div className="fe-footer-col">
                    <h4>Legal</h4>
                    <ul>
                        <li><button type="button" onClick={() => navigate('company')}>Terms &amp; Conditions</button></li>
                        <li><button type="button" onClick={() => navigate('company')}>Privacy Policy</button></li>
                        <li><button type="button" onClick={() => navigate('company')}>Refund Policy</button></li>
                        <li><button type="button" onClick={() => navigate('company')}>Cookie Policy</button></li>
                    </ul>
                </div>
            </div>

            <div className="fe-footer-bottom-bar">
                <span>&copy; 2026 FoodExpress. All rights reserved.</span>
                <div className="fe-footer-bottom-links">
                    <button type="button" onClick={() => navigate('company')}>Terms</button>
                    <button type="button" onClick={() => navigate('company')}>Privacy</button>
                    <button type="button" onClick={() => navigate('support')}>Support</button>
                </div>
            </div>
        </footer>
    );
};

export default Footer;

'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Globe } from 'lucide-react'

export const languages = ['en', 'hi', 'bn'] as const
export type Language = typeof languages[number]
const labels = ['English', 'हिन्दी', 'বাংলা']
const storageKey = 'rojfresh-language'
const translations: Record<string, [string, string]> = {
  'Welcome back': ['फिर से स्वागत है', 'আবার স্বাগতম'],
  'New to RojFresh?': ['RojFresh पर नए हैं?', 'RojFresh-এ নতুন?'],
  'Create your account': ['अपना खाता बनाएँ', 'আপনার অ্যাকাউন্ট তৈরি করুন'],
  'Already have an account?': ['क्या आपका खाता है?', 'ইতিমধ্যে অ্যাকাউন্ট আছে?'],
  'Sign in': ['साइन इन करें', 'সাইন ইন করুন'],
  'Continue with Google': ['Google से जारी रखें', 'Google দিয়ে চালিয়ে যান'],
  'or continue with email': ['या ईमेल से जारी रखें', 'অথবা ইমেইল দিয়ে চালিয়ে যান'],
  'Enter your password': ['अपना पासवर्ड दर्ज करें', 'আপনার পাসওয়ার্ড লিখুন'],
  'Reset your password': ['अपना पासवर्ड रीसेट करें', 'আপনার পাসওয়ার্ড রিসেট করুন'],
  'Enter your email to receive a secure reset link.': ['सुरक्षित रीसेट लिंक पाने के लिए अपना ईमेल दर्ज करें।', 'রিসেট লিঙ্ক পেতে আপনার ইমেইল লিখুন।'],
  'By continuing, you agree to our': ['जारी रखकर आप हमारी शर्तों से सहमत होते हैं', 'চালিয়ে গেলে আপনি আমাদের শর্তে সম্মত হচ্ছেন'],
  'Change Address': ['पता बदलें', 'ঠিকানা পরিবর্তন করুন'],
  'Search area, address or PIN': ['क्षेत्र, पता या पिन खोजें', 'এলাকা, ঠিকানা বা পিন খুঁজুন'],
  'Move map to adjust pin': ['पिन बदलने के लिए नक्शा खिसकाएँ', 'পিন বদলাতে ম্যাপ সরান'],
  'Address lookup is unavailable. Adjust the pin or search again to verify your address.': ['पता उपलब्ध नहीं है। पिन बदलें या फिर खोजें।', 'ঠিকানা খুঁজে পাওয়া যাচ্ছে না। পিন সরান অথবা আবার খুঁজুন।'],
  'Sorry, we don’t deliver to this location yet. Please select another delivery address.': ['क्षमा करें, हम अभी यहाँ डिलीवरी नहीं करते। कृपया दूसरा पता चुनें।', 'দুঃখিত, এখানে এখনও ডেলিভারি করি না। অন্য ঠিকানা বেছে নিন।'],
  'Unable to verify delivery availability. Move the pin or search again.': ['डिलीवरी की उपलब्धता जाँची नहीं जा सकी। पिन बदलें या फिर खोजें।', 'ডেলিভারি যাচাই করা যায়নি। পিন সরান অথবা আবার খুঁজুন।'],
  'Location permission denied or unavailable. Search or move the pin instead.': ['स्थान की अनुमति नहीं मिली। खोजें या पिन बदलें।', 'লোকেশনের অনুমতি নেই বা উপলব্ধ নয়। খুঁজুন অথবা পিন সরান।'],
  'Location is unavailable in this browser. Search or move the pin.': ['इस ब्राउज़र में स्थान उपलब्ध नहीं है। खोजें या पिन बदलें।', 'এই ব্রাউজারে লোকেশন নেই। খুঁজুন অথবা পিন সরান।'],
  'Enter complete address': ['पूरा पता दर्ज करें', 'সম্পূর্ণ ঠিকানা লিখুন'],
  'Edit delivery address': ['डिलीवरी पता बदलें', 'ডেলিভারির ঠিকানা সম্পাদনা করুন'],
  'Selected location': ['चुना गया स्थान', 'নির্বাচিত লোকেশন'],
  'Search or move the map to your doorstep.': ['खोजें या नक्शे को अपने घर तक ले जाएँ।', 'খুঁজুন অথবা ম্যাপ সরিয়ে বাড়ির অবস্থান বেছে নিন।'],
  'Address details are incomplete. Adjust the pin or search for a more precise location.': ['पते की जानकारी अधूरी है। पिन बदलें या सटीक स्थान खोजें।', 'ঠিকানার তথ্য অসম্পূর্ণ। পিন সরান বা আরও নির্ভুল লোকেশন খুঁজুন।'],
  'Checking delivery availability…': ['डिलीवरी की उपलब्धता जाँची जा रही है…', 'ডেলিভারি উপলব্ধতা যাচাই হচ্ছে…'],
  'Delivery available': ['डिलीवरी उपलब्ध है', 'ডেলিভারি উপলব্ধ'],
  'Save address as': ['पता इस नाम से सहेजें', 'ঠিকানার ধরন'],
  'Work': ['कार्यालय', 'অফিস'],
  'Hotel': ['होटल', 'হোটেল'],
  'Other': ['अन्य', 'অন্যান্য'],
  'House / Flat Number': ['मकान / फ्लैट नंबर', 'বাড়ি / ফ্ল্যাট নম্বর'],
  'Floor (Optional)': ['मंज़िल (वैकल्पिक)', 'তলা (ঐচ্ছিক)'],
  'Tower / Block (Optional)': ['टावर / ब्लॉक (वैकल्पिक)', 'টাওয়ার / ব্লক (ঐচ্ছিক)'],
  'Nearby Landmark (Optional)': ['पास का प्रमुख स्थान (वैकल्पिक)', 'কাছের পরিচিত স্থান (ঐচ্ছিক)'],
  'Your Name': ['आपका नाम', 'আপনার নাম'],
  'Phone Number': ['फ़ोन नंबर', 'ফোন নম্বর'],
  'Required': ['आवश्यक', 'আবশ্যক'],
  'Enter a valid 10-digit Indian mobile number.': ['मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।', 'সঠিক ১০ সংখ্যার ভারতীয় মোবাইল নম্বর লিখুন।'],
  'Save Address': ['पता सहेजें', 'ঠিকানা সংরক্ষণ করুন'],
  'Saving Address…': ['पता सहेजा जा रहा है…', 'ঠিকানা সংরক্ষণ হচ্ছে…'],
  'Address needs updating': ['पता अपडेट करना होगा', 'ঠিকানা আপডেট করতে হবে'],
  'Order placed successfully!': ['ऑर्डर सफलतापूर्वक दिया गया!', 'অর্ডার সফলভাবে দেওয়া হয়েছে!'],
  'Order details': ['ऑर्डर का विवरण', 'অর্ডারের বিবরণ'],
  'Thank you for choosing RojFresh. We’ll prepare your fresh order for your scheduled delivery.': ['RojFresh चुनने के लिए धन्यवाद। हम निर्धारित डिलीवरी के लिए आपका ताज़ा ऑर्डर तैयार करेंगे।', 'RojFresh বেছে নেওয়ার জন্য ধন্যবাদ। নির্ধারিত ডেলিভারির জন্য আমরা আপনার টাটকা অর্ডার প্রস্তুত করব।'],
  'Track My Order': ['मेरा ऑर्डर ट्रैक करें', 'আমার অর্ডার ট্র্যাক করুন'],
  "Select location for availability": ["उपलब्धता के लिए स्थान चुनें","উপলব্ধতা জানতে এলাকা বেছে নিন"],
  "Free delivery": ["मुफ़्त डिलीवरी","বিনামূল্যে ডেলিভারি"],

  'Select another location to check delivery.': ['डिलीवरी जाँचने के लिए दूसरी जगह चुनें।', 'ডেলিভারি যাচাই করতে অন্য লোকেশন বেছে নিন।'],
  "Welcome to RojFresh": ["RojFresh में आपका स्वागत है","RojFresh-এ স্বাগতম"],
  "Freshness starts here.": ["ताज़गी यहाँ से शुरू होती है।","এখান থেকেই সতেজতার শুরু।"],
  "Create an account": ["खाता बनाएँ","অ্যাকাউন্ট তৈরি করুন"],
  "Secure account access": ["सुरक्षित खाता प्रवेश","নিরাপদ অ্যাকাউন্ট অ্যাক্সেস"],
  "Hello, sign in": ["नमस्ते, साइन इन करें","হ্যালো, সাইন ইন করুন"],
  "Account options": ["खाते के विकल्प","অ্যাকাউন্টের বিকল্প"],
  "My Profile": ["मेरी प्रोफ़ाइल","আমার প্রোফাইল"],
  "Saved Addresses": ["सहेजे गए पते","সংরক্ষিত ঠিকানা"],
  "Wishlist": ["इच्छा सूची","পছন্দের তালিকা"],
  "Notifications": ["सूचनाएँ","বিজ্ঞপ্তি"],
  "Privacy & Data": ["गोपनीयता और डेटा","গোপনীয়তা ও তথ্য"],
  "Logout": ["लॉग आउट","লগ আউট"],

  'All Categories': ['सभी श्रेणियाँ', 'সব বিভাগ'],
  'Market Fresh': ['बाज़ार से ताज़ा', 'বাজার থেকে টাটকা'],
  'Sourced for your order': ['आपके ऑर्डर के लिए खरीदा गया', 'আপনার অর্ডারের জন্য সংগ্রহ করা হয়'],
  'Scheduled doorstep delivery': ['निर्धारित समय पर घर तक डिलीवरी', 'নির্ধারিত সময়ে বাড়িতে ডেলিভারি'],
  'Quality Assured': ['गुणवत्ता सुनिश्चित', 'গুণমান নিশ্চিত'],
  'Hygienically packed': ['स्वच्छ तरीके से पैक किया गया', 'স্বাস্থ্যসম্মতভাবে প্যাক করা'],
  'Fair Pricing': ['उचित मूल्य', 'সাশ্রয়ী দাম'],
  'Clear portion prices': ['हर हिस्से की स्पष्ट कीमत', 'প্রতি পরিমাণের স্পষ্ট দাম'],
  'Choose your fish and preferred cut for your next delivery.': ['अगली डिलीवरी के लिए अपनी मछली और पसंद की कटिंग चुनें।', 'পরের ডেলিভারির জন্য মাছ ও পছন্দের কাট বেছে নিন।'],
  'Order today and enjoy fresh fish delivered to your doorstep tomorrow morning.': ['आज ऑर्डर करें और कल सुबह घर पर ताज़ी मछली पाएँ।', 'আজ অর্ডার করুন আর কাল সকালে বাড়িতে টাটকা মাছ পান।'],
  'Previous slide': ['पिछली स्लाइड', 'আগের স্লাইড'],
  'Next slide': ['अगली स्लाइड', 'পরের স্লাইড'],
  'Freshness is on its way.': ['ताज़गी आपके रास्ते में है।', 'সতেজতা আপনার পথে।'],
  'Select your delivery location': ['अपना डिलीवरी स्थान चुनें', 'আপনার ডেলিভারির স্থান বেছে নিন'],
  'Checking delivery availability...': ['डिलीवरी की उपलब्धता जाँची जा रही है...', 'ডেলিভারির উপলব্ধতা যাচাই করা হচ্ছে...'],
  'Unable to check delivery availability.': ['डिलीवरी की उपलब्धता जाँची नहीं जा सकी।', 'ডেলিভারির উপলব্ধতা যাচাই করা যায়নি।'],
  'Loading products': ['उत्पाद लोड हो रहे हैं', 'পণ্য লোড হচ্ছে'],
  'Loading categories': ['श्रेणियाँ लोड हो रही हैं', 'বিভাগ লোড হচ্ছে'],
  'Loading orders': ['ऑर्डर लोड हो रहे हैं', 'অর্ডার লোড হচ্ছে'],
  'Loading dashboard': ['डैशबोर्ड लोड हो रहा है', 'ড্যাশবোর্ড লোড হচ্ছে'],
  'Loading RojFresh page': ['RojFresh पेज लोड हो रहा है', 'RojFresh পৃষ্ঠা লোড হচ্ছে'],
  'Working': ['काम जारी है', 'কাজ চলছে'],
  'Checking your cart': ['आपका कार्ट जाँचा जा रहा है', 'আপনার কার্ট যাচাই করা হচ্ছে'],
  'Preparing checkout': ['चेकआउट तैयार हो रहा है', 'চেকআউট প্রস্তুত হচ্ছে'],
  'Connecting to Google': ['Google से जुड़ रहा है', 'Google-এর সঙ্গে সংযোগ হচ্ছে'],
  'Submitting payment details': ['भुगतान विवरण भेजा जा रहा है', 'পেমেন্টের তথ্য পাঠানো হচ্ছে'],
  'Placing order': ['ऑर्डर दिया जा रहा है', 'অর্ডার করা হচ্ছে'],
  'Checking delivery status': ['डिलीवरी की स्थिति जाँची जा रही है', 'ডেলিভারির অবস্থা যাচাই হচ্ছে'],
  'OUTSIDE SERVICE AREA': ['सेवा क्षेत्र से बाहर', 'পরিষেবা এলাকার বাইরে'],
  'SERVICE AVAILABLE': ['सेवा उपलब्ध है', 'পরিষেবা উপলব্ধ'],
  'Freshness is not far away.': ['ताज़गी आपसे दूर नहीं है।', 'সতেজতা আপনার থেকে দূরে নয়।'],
  'Delivery is currently unavailable at your selected location.': ['आपके चुने हुए स्थान पर अभी डिलीवरी उपलब्ध नहीं है।', 'আপনার নির্বাচিত এলাকায় এখন ডেলিভারি উপলব্ধ নেই।'],
  'Delivery unavailable at this location.': ['इस स्थान पर डिलीवरी उपलब्ध नहीं है।', 'এই এলাকায় ডেলিভারি উপলব্ধ নেই।'],
  'Delivery available at your location.': ['आपके स्थान पर डिलीवरी उपलब्ध है।', 'আপনার এলাকায় ডেলিভারি উপলব্ধ।'],
  'Select location': ['स्थान चुनें', 'এলাকা বেছে নিন'],
  'Change location': ['स्थान बदलें', 'এলাকা পরিবর্তন করুন'],
  'Morning Delivery': ['सुबह डिलीवरी', 'সকালের ডেলিভারি'],
  'Shop by Category': ['श्रेणी के अनुसार खरीदें', 'বিভাগ অনুযায়ী কিনুন'],
  'All Fish': ['सभी मछलियाँ', 'সব মাছ'],
  'Filters': ['फ़िल्टर', 'ফিল্টার'],
  'Bestsellers': ['सबसे अधिक बिकने वाले', 'বেশি বিক্রি হয়'],
  'Clear': ['हटाएँ', 'মুছুন'],
  'Home': ['होम', 'হোম'],
  'Shop Fish': ['मछली खरीदें', 'মাছ কিনুন'],
  'Account': ['खाता', 'অ্যাকাউন্ট'],
  'My Account': ['मेरा खाता', 'আমার অ্যাকাউন্ট'],
  'My Orders': ['मेरे ऑर्डर', 'আমার অর্ডার'],
  'Cart': ['कार्ट', 'কার্ট'],
  'Sign In': ['साइन इन', 'সাইন ইন'],
  'Create Account': ['खाता बनाएँ', 'অ্যাকাউন্ট তৈরি করুন'],
  'Categories': ['श्रेणियाँ', 'বিভাগ'],
  'How It Works': ['यह कैसे काम करता है', 'কীভাবে কাজ করে'],
  'About Us': ['हमारे बारे में', 'আমাদের সম্পর্কে'],
  'Search fish': ['मछली खोजें', 'মাছ খুঁজুন'],
  'Shop Fresh Fish': ['ताज़ी मछली खरीदें', 'তাজা মাছ কিনুন'],
  'FRESH FROM THE MARKET': ['बाज़ार से ताज़ा', 'বাজার থেকে টাটকা'],
  'Fresh fish,': ['ताज़ी मछली,', 'টাটকা মাছ,'],
  'cut your way.': ['आपकी पसंद की कटिंग।', 'আপনার পছন্দের কাট।'],
  'Bengal’s favourite,': ['बंगाल की पसंद,', 'বাংলার প্রিয়,'],
  'fresh Hilsa.': ['ताज़ी हिलसा।', 'টাটকা ইলিশ।'],
  'Fresh prawns,': ['ताज़े झींगे,', 'টাটকা চিংড়ি,'],
  'full of flavour.': ['स्वाद से भरपूर।', 'স্বাদে ভরপুর।'],
  'Your favourite fish,': ['आपकी पसंद की मछली,', 'আপনার পছন্দের মাছ,'],
  'your perfect cut.': ['आपकी पसंद की कटिंग।', 'আপনার পছন্দের কাট।'],
  'Premium catch,': ['प्रीमियम मछली,', 'সেরা মাছ,'],
  'exceptional taste.': ['बेमिसाल स्वाद।', 'অসাধারণ স্বাদ।'],
  'Bengal’s markets,': ['बंगाल के बाज़ार से,', 'বাংলার বাজার থেকে,'],
  'fresh to your door.': ['आपके घर तक ताज़ा।', 'টাটকা আপনার দুয়ারে।'],
  'Order today.': ['आज ऑर्डर करें।', 'আজ অর্ডার করুন।'],
  'Fresh tomorrow.': ['कल ताज़ा पाएँ।', 'কাল টাটকা পান।'],
  'Add to cart': ['कार्ट में जोड़ें', 'কার্টে যোগ করুন'],
  'ADD': ['जोड़ें', 'যোগ করুন'],
  'Choose options': ['विकल्प चुनें', 'বিকল্প বেছে নিন'],
  'Search': ['खोजें', 'খুঁজুন'],
  'Orders': ['ऑर्डर', 'অর্ডার'],
  'Register': ['पंजीकरण करें', 'নিবন্ধন করুন'],
  'Full Name': ['पूरा नाम', 'পুরো নাম'],
  'Mobile Number': ['मोबाइल नंबर', 'মোবাইল নম্বর'],
  'Email Address': ['ईमेल पता', 'ইমেল ঠিকানা'],
  'Password': ['पासवर्ड', 'পাসওয়ার্ড'],
  'Terms of Service': ['सेवा की शर्तें', 'পরিষেবার শর্তাবলি'],
  'Privacy Policy': ['गोपनीयता नीति', 'গোপনীয়তা নীতি'],
  'Forgot password?': ['पासवर्ड भूल गए?', 'পাসওয়ার্ড ভুলে গেছেন?'],
  'Resend Verification Email': ['सत्यापन ईमेल फिर भेजें', 'যাচাইয়ের ইমেল আবার পাঠান'],
  'Registered Email Address': ['पंजीकृत ईमेल पता', 'নিবন্ধিত ইমেল ঠিকানা'],
  'Send Reset Link': ['रीसेट लिंक भेजें', 'রিসেট লিঙ্ক পাঠান'],
  'Back to Sign In': ['साइन इन पर लौटें', 'সাইন ইনে ফিরুন'],
  'Checkout': ['चेकआउट', 'চেকআউট'],
  'Your cart is empty': ['आपका कार्ट खाली है', 'আপনার কার্ট খালি'],
  'Shop the catch': ['मछली खरीदें', 'মাছ কিনুন'],
  'Customer Details': ['ग्राहक का विवरण', 'ক্রেতার বিবরণ'],
  'Full name': ['पूरा नाम', 'পুরো নাম'],
  'Mobile number': ['मोबाइल नंबर', 'মোবাইল নম্বর'],
  'Email address': ['ईमेल पता', 'ইমেল ঠিকানা'],
  'Delivery date': ['डिलीवरी की तारीख', 'ডেলিভারির তারিখ'],
  'Select an available date': ['उपलब्ध तारीख चुनें', 'উপলব্ধ তারিখ বেছে নিন'],
  'Use a Saved Delivery Address': ['सहेजा गया पता चुनें', 'সংরক্ষিত ঠিকানা ব্যবহার করুন'],
  'Add new address': ['नया पता जोड़ें', 'নতুন ঠিকানা যোগ করুন'],
  'Delivery instructions (optional)': ['डिलीवरी निर्देश (वैकल्पिक)', 'ডেলিভারির নির্দেশ (ঐচ্ছিক)'],
  'Promo / Coupon Code': ['प्रोमो / कूपन कोड', 'প্রোমো / কুপন কোড'],
  'Apply': ['लागू करें', 'প্রয়োগ করুন'],
  'Payment method': ['भुगतान का तरीका', 'পেমেন্ট পদ্ধতি'],
  'Order Summary': ['ऑर्डर का सारांश', 'অর্ডারের সারাংশ'],
  'Subtotal': ['उप-योग', 'উপমোট'],
  'Discount': ['छूट', 'ছাড়'],
  'Delivery': ['डिलीवरी', 'ডেলিভারি'],
  'Total': ['कुल', 'মোট'],
  'Payment status': ['भुगतान की स्थिति', 'পেমেন্টের অবস্থা'],
  'Order Status': ['ऑर्डर की स्थिति', 'অর্ডারের অবস্থা'],
  'Order reference': ['ऑर्डर संदर्भ', 'অর্ডার রেফারেন্স'],
  'Cancel Order': ['ऑर्डर रद्द करें', 'অর্ডার বাতিল করুন'],
  'Continue Shopping': ['खरीदारी जारी रखें', 'কেনাকাটা চালিয়ে যান'],
  'Back': ['वापस', 'ফিরুন'],
  'Retry': ['फिर कोशिश करें', 'আবার চেষ্টা করুন'],
  'Your cart is': ['आपका कार्ट', 'আপনার কার্ট'],
  'empty': ['खाली है', 'খালি'],
  'Browse Fresh Fish': ['ताज़ी मछली देखें', 'টাটকা মাছ দেখুন'],
  'View Popular Picks': ['लोकप्रिय विकल्प देखें', 'জনপ্রিয় মাছ দেখুন'],
  'Prepared to Order': ['ऑर्डर के अनुसार तैयार', 'অর্ডার অনুযায়ী প্রস্তুত'],
  'Your total savings': ['आपकी कुल बचत', 'আপনার মোট সাশ্রয়'],
  'Remove': ['हटाएँ', 'সরান'],
  'Bill details': ['बिल का विवरण', 'বিলের বিবরণ'],
  'Items total': ['वस्तुओं का कुल', 'পণ্যের মোট'],
  'Delivery charge': ['डिलीवरी शुल्क', 'ডেলিভারি চার্জ'],
  'Free delivery savings': ['मुफ़्त डिलीवरी से बचत', 'বিনামূল্যে ডেলিভারিতে সাশ্রয়'],
  'Total Payable': ['देय कुल राशि', 'মোট প্রদেয়'],
  'Cancellation Policy': ['रद्द करने की नीति', 'বাতিলের নীতি'],
  'Read full policy': ['पूरी नीति पढ़ें', 'সম্পূর্ণ নীতি পড়ুন'],
  'Add a New Address': ['नया पता जोड़ें', 'নতুন ঠিকানা যোগ করুন'],
  'Your saved addresses': ['आपके सहेजे गए पते', 'আপনার সংরক্ষিত ঠিকানা'],
  'No saved addresses yet': ['अभी कोई पता सहेजा नहीं है', 'এখনও কোনো ঠিকানা সংরক্ষিত নেই'],
  'Default': ['डिफ़ॉल्ट', 'ডিফল্ট'],
  'Serviceable': ['डिलीवरी उपलब्ध', 'ডেলিভারি সম্ভব'],
  'Not serviceable': ['डिलीवरी उपलब्ध नहीं', 'ডেলিভারি সম্ভব নয়'],
  'Edit': ['संपादित करें', 'সম্পাদনা করুন'],
  'Set Default': ['डिफ़ॉल्ट बनाएँ', 'ডিফল্ট করুন'],
  'Delete': ['हटाएँ', 'মুছুন'],
  'Delivering to': ['डिलीवरी का पता', 'ডেলিভারির ঠিকানা'],
  'Change': ['बदलें', 'পরিবর্তন করুন'],
  'Delivery Schedule': ['डिलीवरी समय-सारणी', 'ডেলিভারির সময়সূচি'],
  'Payment Method': ['भुगतान का तरीका', 'পেমেন্ট পদ্ধতি'],
  'Select Delivery Address': ['डिलीवरी का पता चुनें', 'ডেলিভারির ঠিকানা বেছে নিন'],
  'Proceed': ['आगे बढ़ें', 'এগিয়ে যান'],
  'Continue to Delivery & Payment': ['डिलीवरी और भुगतान पर जाएँ', 'ডেলিভারি ও পেমেন্টে যান'],
  'Our Process': ['हमारी प्रक्रिया', 'আমাদের প্রক্রিয়া'],
  'Delivery Areas': ['डिलीवरी क्षेत्र', 'ডেলিভারি এলাকা'],
  'Check Your Delivery Address': ['डिलीवरी का पता जाँचें', 'ডেলিভারির ঠিকানা যাচাই করুন'],
  'Useful Links': ['उपयोगी लिंक', 'প্রয়োজনীয় লিঙ্ক'],
  'Customer Support': ['ग्राहक सहायता', 'গ্রাহক সহায়তা'],
  'Company Information': ['कंपनी की जानकारी', 'কোম্পানির তথ্য'],
  'Help & Support': ['सहायता', 'সাহায্য ও সহায়তা'],
  'Name': ['नाम', 'নাম'],
  'Mobile': ['मोबाइल', 'মোবাইল'],
  'Email': ['ईमेल', 'ইমেল'],
  'Active': ['सक्रिय', 'সক্রিয়'],
  'Search orders': ['ऑर्डर खोजें', 'অর্ডার খুঁজুন'],
  'Status': ['स्थिति', 'অবস্থা'],
  'All statuses': ['सभी स्थितियाँ', 'সব অবস্থা'],
  'Print': ['प्रिंट', 'প্রিন্ট'],
  'Close': ['बंद करें', 'বন্ধ করুন'],
  'Order': ['ऑर्डर', 'অর্ডার'],
  'Customer': ['ग्राहक', 'ক্রেতা'],
  'Payment': ['भुगतान', 'পেমেন্ট'],
  'Details': ['विवरण', 'বিবরণ'],
  'View Order': ['ऑर्डर देखें', 'অর্ডার দেখুন'],
  'Previous': ['पिछला', 'আগের'],
  'Next': ['अगला', 'পরবর্তী'],
  'Cancel': ['रद्द करें', 'বাতিল করুন'],
  'Delivery partners': ['डिलीवरी साथी', 'ডেলিভারি পার্টনার'],
  'Assign delivery partner': ['डिलीवरी साथी नियुक्त करें', 'ডেলিভারি পার্টনার নিয়োগ করুন'],
  'Choose a partner': ['साथी चुनें', 'পার্টনার বেছে নিন'],
  'Delivery confirmation': ['डिलीवरी की पुष्टि', 'ডেলিভারি নিশ্চিতকরণ'],
  'Get delivery code': ['डिलीवरी कोड पाएँ', 'ডেলিভারি কোড নিন'],
  'Before handover': ['सौंपने से पहले', 'হস্তান্তরের আগে'],
  'Next stop': ['अगला पड़ाव', 'পরবর্তী গন্তব্য'],
  'Log out': ['लॉग आउट', 'লগ আউট'],
  'Call': ['कॉल करें', 'কল করুন'],
  'Accept': ['स्वीकार करें', 'গ্রহণ করুন'],
  'Start delivery': ['डिलीवरी शुरू करें', 'ডেলিভারি শুরু করুন'],
  'Arrived': ['पहुँच गए', 'পৌঁছেছি'],
  'Verify delivery code': ['डिलीवरी कोड सत्यापित करें', 'ডেলিভারি কোড যাচাই করুন'],
  'Record cash received': ['प्राप्त नकद दर्ज करें', 'প্রাপ্ত নগদ লিখুন'],
  'Report issue': ['समस्या बताएँ', 'সমস্যা জানান'],
  'Terms and Conditions': ['नियम और शर्तें', 'নিয়ম ও শর্তাবলি'],
  'Refund Policy': ['रिफंड नीति', 'রিফান্ড নীতি'],
  'Delivery Policy': ['डिलीवरी नीति', 'ডেলিভারি নীতি'],
  'Refund and Cancellation Policy': ['रिफंड और रद्द करने की नीति', 'রিফান্ড ও বাতিলের নীতি'],
  'Last updated': ['अंतिम अपडेट', 'শেষ আপডেট'],
  'On this page': ['इस पृष्ठ पर', 'এই পৃষ্ঠায়'],
  'Daily Essentials': ['रोज़ की ज़रूरतें', 'প্রতিদিনের প্রয়োজন'],
  'Bengali Special': ['बंगाली स्पेशल', 'বাংলার বিশেষ'],
  'Premium Fish': ['प्रीमियम मछली', 'প্রিমিয়াম মাছ'],
  'Prawns & Seafood': ['झींगे और समुद्री भोजन', 'চিংড়ি ও সামুদ্রিক খাবার'],
  'River Fish': ['नदी की मछली', 'নদীর মাছ'],
  'Sea Fish': ['समुद्री मछली', 'সমুদ্রের মাছ'],
  'Rohu': ['रोहू', 'রুই'],
  'Katla': ['कतला', 'কাতলা'],
  'Hilsa': ['हिलसा', 'ইলিশ'],
  'Prawns': ['झींगे', 'চিংড়ি'],
  'Bhetki': ['भेटकी', 'ভেটকি'],
  'Pabda': ['पाबदा', 'পাবদা'],
  'Tangra': ['टांगरा', 'ট্যাংরা'],
  'Tilapia': ['तिलापिया', 'তেলাপিয়া'],
  'Search fish by name': ['मछली का नाम खोजें', 'মাছের নাম খুঁজুন'],
  'Search fish in English, Hindi or Bengali': ['अंग्रेज़ी, हिन्दी या बंगाली में मछली खोजें', 'ইংরেজি, হিন্দি বা বাংলায় মাছ খুঁজুন'],
  'Search for': ['खोजें', 'খুঁজুন'],
  'Loading fish…': ['मछली लोड हो रही है…', 'মাছ লোড হচ্ছে…'],
  'In stock': ['स्टॉक में', 'স্টকে আছে'],
  'Unavailable': ['उपलब्ध नहीं', 'পাওয়া যাচ্ছে না'],
  'Customer Help': ['ग्राहक सहायता', 'গ্রাহক সহায়তা'],
  'Frequently Asked Questions': ['अक्सर पूछे जाने वाले प्रश्न', 'প্রায়শই জিজ্ঞাসিত প্রশ্ন'],
  'Everything you need to know about ordering fresh fish.': ['ताज़ी मछली ऑर्डर करने की जानकारी।', 'টাটকা মাছ অর্ডারের প্রয়োজনীয় তথ্য।'],
  'Still have questions?': ['और सवाल हैं?', 'আরও প্রশ্ন আছে?'],
  'Contact Support': ['सहायता से संपर्क करें', 'সহায়তায় যোগাযোগ করুন'],
  'How much is delivery?': ['डिलीवरी शुल्क कितना है?', 'ডেলিভারি চার্জ কত?'],
  'Can I choose the cut?': ['क्या मैं कटिंग चुन सकता हूँ?', 'আমি কি কাট বেছে নিতে পারি?'],
  'What will my fish weigh after cleaning?': ['सफाई के बाद मछली का वज़न कितना होगा?', 'পরিষ্কারের পরে মাছের ওজন কত হবে?'],
  'Open a fish to see its available cuts. The portion total includes any preparation charge.': ['उपलब्ध कटिंग देखने के लिए मछली खोलें। हिस्से की कुल कीमत में तैयारी का शुल्क शामिल है।', 'উপলব্ধ কাট দেখতে মাছ খুলুন। অংশের মোট দামে প্রস্তুতির চার্জ অন্তর্ভুক্ত।'],
  'Check the weight label when choosing a portion. Pre-cleaning weight includes parts removed during cleaning. Cleaned weight is the final weight.': ['हिस्सा चुनते समय वज़न का लेबल देखें। सफाई से पहले के वज़न में निकाले गए हिस्से शामिल हैं। साफ वज़न अंतिम वज़न है।', 'অংশ বাছার সময় ওজনের লেবেল দেখুন। পরিষ্কারের আগের ওজনে বাদ দেওয়া অংশ থাকে। পরিষ্কার ওজনই চূড়ান্ত ওজন।'],
  'Check your delivery area to see the fee and any free delivery threshold.': ['शुल्क और मुफ़्त डिलीवरी की सीमा के लिए अपना क्षेत्र जाँचें।', 'চার্জ ও বিনামূল্যে ডেলিভারির সীমা দেখতে এলাকা যাচাই করুন।'],
  'The RojFresh Journey': ['RojFresh की प्रक्रिया', 'RojFresh-এর যাত্রা'],
  'Fresh Sourcing': ['ताज़ी मछली की खरीद', 'টাটকা মাছ সংগ্রহ'],
  'Clean & Prepare': ['सफाई और तैयारी', 'পরিষ্কার ও প্রস্তুতি'],
  'We source fish from the market for your order.': ['हम आपके ऑर्डर के लिए बाज़ार से मछली लाते हैं।', 'আপনার অর্ডারের জন্য বাজার থেকে মাছ আনি।'],
  'Cleaned and cut to your preference.': ['आपकी पसंद के अनुसार सफाई और कटिंग।', 'আপনার পছন্দমতো পরিষ্কার ও কাটা হয়।'],
  'Delivered in your confirmed morning window.': ['तय सुबह के समय में डिलीवरी।', 'নিশ্চিত সকালের সময়ে ডেলিভারি।'],
  'Full Name *': ['पूरा नाम *', 'পুরো নাম *'],
  'Mobile Number (+91) *': ['मोबाइल नंबर (+91) *', 'মোবাইল নম্বর (+91) *'],
  'Save & Continue': ['सहेजें और आगे बढ़ें', 'সংরক্ষণ করে এগিয়ে যান'],
  'Secured by Supabase Auth': ['Supabase Auth द्वारा सुरक्षित', 'Supabase Auth দ্বারা সুরক্ষিত'],
  'Sign in required to place your order': ['ऑर्डर देने के लिए साइन इन करें', 'অর্ডার দিতে সাইন ইন করুন'],
  'Sign In / Create Account': ['साइन इन / खाता बनाएँ', 'সাইন ইন / অ্যাকাউন্ট তৈরি করুন'],
  'Verified order & morning delivery scheduling': ['सत्यापित ऑर्डर और सुबह की डिलीवरी का समय', 'যাচাইকৃত অর্ডার ও সকালের ডেলিভারির সময়সূচি'],
  'Payments are currently unavailable.': ['अभी भुगतान उपलब्ध नहीं है।', 'এখন পেমেন্ট উপলব্ধ নেই।'],
  'Unable to load order': ['ऑर्डर लोड नहीं हो सका', 'অর্ডার লোড করা যায়নি'],
  'Continue shopping': ['खरीदारी जारी रखें', 'কেনাকাটা চালিয়ে যান'],
  'Your Catch': ['आपकी मछली', 'আপনার মাছ'],
  'Item details unavailable.': ['वस्तु का विवरण उपलब्ध नहीं है।', 'পণ্যের বিবরণ পাওয়া যাচ্ছে না।'],
  'All My Orders': ['मेरे सभी ऑर्डर', 'আমার সব অর্ডার'],
  'Unavailable — remove to continue': ['अनुपलब्ध — आगे बढ़ने के लिए हटाएँ', 'পাওয়া যাচ্ছে না — এগোতে সরান'],
  'Add your delivery address to continue with morning delivery.': ['सुबह की डिलीवरी के लिए अपना पता जोड़ें।', 'সকালের ডেলিভারির জন্য ঠিকানা যোগ করুন।'],
  'FREE': ['मुफ़्त', 'বিনামূল্যে'],
  'Your Orders': ['आपके ऑर्डर', 'আপনার অর্ডার'],
  'Sign in to view your orders': ['ऑर्डर देखने के लिए साइन इन करें', 'অর্ডার দেখতে সাইন ইন করুন'],
  'Create New Account': ['नया खाता बनाएँ', 'নতুন অ্যাকাউন্ট তৈরি করুন'],
  'Track Your Orders': ['अपने ऑर्डर ट्रैक करें', 'আপনার অর্ডার ট্র্যাক করুন'],
  'Order History': ['ऑर्डर इतिहास', 'অর্ডারের ইতিহাস'],
  'Secure & Private': ['सुरक्षित और निजी', 'সুরক্ষিত ও ব্যক্তিগত'],
  'All Orders': ['सभी ऑर्डर', 'সব অর্ডার'],
  'Delivered': ['डिलीवर हुआ', 'ডেলিভারি হয়েছে'],
  'Cancelled': ['रद्द हुआ', 'বাতিল হয়েছে'],
  'No orders found': ['कोई ऑर्डर नहीं मिला', 'কোনো অর্ডার পাওয়া যায়নি'],
  'View order': ['ऑर्डर देखें', 'অর্ডার দেখুন'],
  'Buy again': ['फिर खरीदें', 'আবার কিনুন'],
  'Delivery location': ['डिलीवरी का स्थान', 'ডেলিভারির এলাকা'],
  'Select Delivery Location': ['डिलीवरी का स्थान चुनें', 'ডেলিভারির এলাকা বেছে নিন'],
  'Change Location': ['स्थान बदलें', 'এলাকা পরিবর্তন করুন'],
  'Confirm Location': ['स्थान की पुष्टि करें', 'অবস্থান নিশ্চিত করুন'],
  'Use my current location': ['मेरा वर्तमान स्थान उपयोग करें', 'আমার বর্তমান অবস্থান ব্যবহার করুন'],
  'Search delivery address': ['डिलीवरी का पता खोजें', 'ডেলিভারির ঠিকানা খুঁজুন'],
  'Recommended': ['अनुशंसित', 'প্রস্তাবিত'],
  'Most Popular': ['सबसे लोकप्रिय', 'সবচেয়ে জনপ্রিয়'],
  'New Arrivals': ['नए उत्पाद', 'নতুন পণ্য'],
  'Out of stock': ['स्टॉक में नहीं', 'স্টকে নেই'],
  'In progress': ['प्रगति पर', 'চলছে'],
  'Delivery instructions': ['डिलीवरी निर्देश', 'ডেলিভারির নির্দেশ'],
  'Address': ['पता', 'ঠিকানা'],
  'Phone number': ['फ़ोन नंबर', 'ফোন নম্বর'],
  'Save address': ['पता सहेजें', 'ঠিকানা সংরক্ষণ করুন'],
  'Place Order': ['ऑर्डर दें', 'অর্ডার দিন'],
  'Cash on Delivery': ['कैश ऑन डिलीवरी', 'ক্যাশ অন ডেলিভারি'],
  'Apply coupon': ['कूपन लागू करें', 'কুপন প্রয়োগ করুন'],
  'Order confirmed': ['ऑर्डर की पुष्टि हुई', 'অর্ডার নিশ্চিত হয়েছে'],
  'Delivery fee': ['डिलीवरी शुल्क', 'ডেলিভারি চার্জ'],
  'Price: Low to High': ['कीमत: कम से अधिक', 'দাম: কম থেকে বেশি'],
  'Price: High to Low': ['कीमत: अधिक से कम', 'দাম: বেশি থেকে কম'],
  'Highest Discount': ['सबसे अधिक छूट', 'সর্বোচ্চ ছাড়'],
  'Name: A to Z': ['नाम: A से Z', 'নাম: A থেকে Z'],
  'Sort': ['क्रमबद्ध करें', 'সাজান'],
  'Sort fish': ['मछली क्रमबद्ध करें', 'মাছ সাজান'],
  'Clear all': ['सभी हटाएँ', 'সব সরান'],
  'Portion price': ['हिस्से की कीमत', 'অংশের দাম'],
  'Fish category': ['मछली की श्रेणी', 'মাছের বিভাগ'],
  'Available weight': ['उपलब्ध वज़न', 'উপলব্ধ ওজন'],
  'Cut & preparation': ['कटिंग और तैयारी', 'কাট ও প্রস্তুতি'],
  'Availability & preferences': ['उपलब्धता और पसंद', 'প্রাপ্যতা ও পছন্দ'],
  'Sold out': ['बिक गया', 'স্টক শেষ'],
  'Reset all': ['सभी रीसेट करें', 'সব রিসেট করুন'],
  'Whole Fish': ['पूरी मछली', 'আস্ত মাছ'],
  'Cleaned Fish': ['साफ मछली', 'পরিষ্কার মাছ'],
  'Bengali Curry Cut': ['बंगाली करी कट', 'বাঙালি ঝোলের কাট'],
  'Small Curry Cut': ['छोटे करी पीस', 'ছোট ঝোলের টুকরো'],
  'Medium Curry Cut': ['मध्यम करी पीस', 'মাঝারি ঝোলের টুকরো'],
  'Large Curry Cut': ['बड़े करी पीस', 'বড় ঝোলের টুকরো'],
  'Steak Cut': ['स्टेक कट', 'স্টেক কাট'],
  'Boneless Fillet': ['बिना काँटे की फिलेट', 'কাঁটাহীন ফিলে'],
  'Skinless Fillet': ['बिना त्वचा की फिलेट', 'চামড়া ছাড়া ফিলে'],
  'Head Piece': ['सिर का टुकड़ा', 'মাথার টুকরো'],
  'Tail Piece': ['पूँछ का टुकड़ा', 'লেজের টুকরো'],
  'Without Head': ['बिना सिर', 'মাথা ছাড়া'],
  'Without Tail': ['बिना पूँछ', 'লেজ ছাড়া'],
  'Whole Prawn': ['पूरा झींगा', 'আস্ত চিংড়ি'],
  'Whole Crab': ['पूरा केकड़ा', 'আস্ত কাঁকড়া'],
  'Cleaned Prawn': ['साफ झींगा', 'পরিষ্কার চিংড়ি'],
  'Deveined Prawn': ['नस निकाला झींगा', 'শিরা ছাড়ানো চিংড়ি'],
  'Shell Removed': ['खोल हटाया हुआ', 'খোলস ছাড়ানো'],
  'Cleaned Crab': ['साफ केकड़ा', 'পরিষ্কার কাঁকড়া'],
  'Curry Cut': ['करी कट', 'ঝোলের কাট'],
  'Fry Cut': ['तलने के लिए कट', 'ভাজার কাট'],
  'Large Pieces': ['बड़े टुकड़े', 'বড় টুকরো'],
  'No matches. Try another name or clear filters.': ['कोई परिणाम नहीं। दूसरा नाम आज़माएँ या फ़िल्टर हटाएँ।', 'কোনো ফল নেই। অন্য নাম চেষ্টা করুন বা ফিল্টার সরান।'],
}

export function translate(language: Language, text: string) {
  return language === 'en' ? text : translations[text]?.[language === 'hi' ? 0 : 1] ?? text
}

export function localized(language: Language, values: { en: string; hi?: string; bn?: string }) {
  return values[language]?.trim() || translate(language, values.en)
}

const LanguageContext = createContext<{ language: Language; change: (language: Language) => void; t: (text: string) => string }>({
  language: 'en', change: () => {}, t: text => text,
})

export function LanguageProvider({ children, initialLanguage = 'en' }: { children: ReactNode; initialLanguage?: Language }) {
  const [language, setLanguage] = useState<Language>(initialLanguage)
  useEffect(() => {
    const read = () => {
      try {
        const value = new URLSearchParams(window.location.search).get('lang') || localStorage.getItem(storageKey)
        if (languages.includes(value as Language)) {
          setLanguage(value as Language)
          localStorage.setItem(storageKey, value!)
        }
      } catch {}
    }
    read()
    window.addEventListener('storage', read)
    return () => window.removeEventListener('storage', read)
  }, [])
  useEffect(() => { document.documentElement.lang = language }, [language])
  function change(value: Language) {
    setLanguage(value)
    try { localStorage.setItem(storageKey, value) } catch {}
    if (window.location.pathname === '/') {
      const url = new URL(window.location.href)
      if (value === 'en') url.searchParams.delete('lang')
      else url.searchParams.set('lang', value)
      window.history.replaceState(null, '', url)
    }
  }
  return <LanguageContext.Provider value={{ language, change, t: text => translate(language, text) }}>{children}</LanguageContext.Provider>
}

export function useLanguage() { return useContext(LanguageContext) }

export function Text({ children }: { children: string }) {
  const { t } = useLanguage()
  return t(children)
}

export function LanguageSelector() {
  const { language, change } = useLanguage()
  const menu = useRef<HTMLDetailsElement>(null)
  const [intro, setIntro] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    try {
      if (!localStorage.getItem('rojfresh-language-intro')) {
        timer = window.setTimeout(() => {
          setIntro(true)
          try { localStorage.setItem('rojfresh-language-intro', '1') } catch {}
        }, 0)
      }
    } catch {}
    return () => window.clearTimeout(timer)
  }, [])
  return <div className="language-selector" data-intro={intro || undefined}>
    <details className="desktop-language-menu" ref={menu} onKeyDown={event => {
      if (event.key === 'Escape' && menu.current) {
        menu.current.open = false
        menu.current.querySelector('summary')?.focus()
      }
    }}>
      <summary aria-label="Language"><Globe size={17} aria-hidden="true" />{labels[languages.indexOf(language)]}<ChevronDown size={14} aria-hidden="true" /></summary>
      <div className="desktop-language-options">
        {languages.map((value, index) => <button type="button" key={value} lang={value} aria-pressed={language === value}
          onClick={() => { change(value); if (menu.current) { menu.current.open = false; menu.current.querySelector('summary')?.focus() } }}>
          {labels[index]} {language === value && <Check size={14} aria-hidden="true" />}
        </button>)}
      </div>
    </details>
  </div>
}

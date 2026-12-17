// Open a draft for the visitor to review. Nothing is sent by this website.
(function () {
  'use strict';
  document.querySelectorAll('form[data-enquiry]').forEach(form => {
    form.addEventListener('input', event => event.target.setCustomValidity(''));
    form.addEventListener('reset', () => {
      form.querySelectorAll('[required]').forEach(field => field.setCustomValidity(''));
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      for (const field of form.querySelectorAll('[required]')) {
        if (!field.value.trim()) {
          field.setCustomValidity('Please fill in this field.');
          field.reportValidity();
          return;
        }
      }

      const fields = new FormData(form);
      const general = form.hasAttribute('data-general');
      const subject = form.dataset.enquiry + (general ? ' enquiry' : ' quotation request');
      const body = [
        'Hello Cool Zone Air Systems,',
        general ? null : 'Please send me a quotation for ' + form.dataset.enquiry + '.',
        '',
        fields.get('comments').trim(),
        '',
        'Name: ' + fields.get('yourname').trim(),
        'Site location: ' + fields.get('city').trim(),
        fields.get('phone') && 'Phone: ' + fields.get('phone').trim(),
        fields.get('email') && 'Email: ' + fields.get('email').trim()
      ].filter(line => line !== null).join('\r\n');

      if (event.submitter?.value === 'whatsapp') {
        window.open('https://wa.me/918008183333?text=' + encodeURIComponent(body), '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = 'mailto:info@coolzone.in?subject=' +
          encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      }
    });
    form.hidden = false;
  });
})();

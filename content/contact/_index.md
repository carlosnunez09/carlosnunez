---
title: "Contact Me"
layout: "contact"
url: "/contact/"
summary: "Get in touch with me"
ShowToc: false
ShowBreadCrumbs: false
---

{{< rawhtml >}}

<p>I'd love to hear from you! Whether you have a question, want to collaborate, or just want to say hello, fill out the form below.</p>

<form name="contact" method="POST" action="https://api.web3forms.com/submit" class="contact-form">
  <input type="hidden" name="access_key" value="db199488-f5aa-48a7-b742-8d55f6c8f8fb" />
  <input type="hidden" name="redirect" value="https://andmecarlos.com/contact/thanks/" />
  <input type="hidden" name="subject" value="New message from andmecarlos.com" />
  <p style="display:none;">
    <label>Don't fill this out: <input name="botcheck" /></label>
  </p>
  <p><label>YOUR NAME <input type="text" name="name" required autocomplete="name" placeholder="John Doe" /></label></p>
  <p><label>YOUR EMAIL <input type="email" name="email" required autocomplete="email" placeholder="you@example.com" /></label></p>
  <p><label>MESSAGE <textarea name="message" rows="5" required placeholder="What's on your mind?"></textarea></label></p>
  <p><button type="submit">Send message</button></p>
</form>

<h2>Connect with me</h2>
<p>You can also find me on <a href="https://github.com/carlosnunez09">GitHub</a>, <a href="https://www.instagram.com/andmecarlos/">Instagram</a> and <a href="https://stackoverflow.com/users/18114507/carlos-nunez">Stack Overflow</a>.</p>

{{< /rawhtml >}}

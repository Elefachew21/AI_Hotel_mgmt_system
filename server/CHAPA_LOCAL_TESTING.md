# Chapa local testing

Chapa's server callback must be publicly reachable over HTTPS. Do not point
`CHAPA_CALLBACK_URL` at localhost when testing callbacks.

1. Start the backend on port `3132` and the frontend on port `5173`.
2. Start a tunnel restricted to the backend port, for example:

   `ngrok http 3132`

3. Configure the backend environment with the generated HTTPS URL:

   `CHAPA_CALLBACK_URL=https://<public-tunnel-host>/api/payments/chapa/callback`

   `CHAPA_FRONTEND_RETURN_URL=http://localhost:5173/payment/chapa/return`

4. Keep `CHAPA_ENV` and the matching Chapa secret key in the same environment.

The initialization payload then contains two different URLs: Chapa sends its
server callback to the tunnel, while the customer's browser returns directly
to the frontend with the merchant `tx_ref` in the `reference` query parameter.

Expose only the backend HTTP port through the tunnel. Do not expose MongoDB,
secrets, storage directories, or unrelated services.

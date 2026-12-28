module beckn-onix-nodejs-go-shared-library

go 1.25.5

require (
	github.com/santhosh-tekuri/jsonschema/v6 v6.0.1 // indirect
	golang.org/x/crypto v0.36.0 // indirect
)

require github.com/hashicorp/go-cleanhttp v0.5.2 // indirect

require github.com/zenazn/pkcs7pad v0.0.0-20170308005700-253a5b1f0e03 // indirect

require golang.org/x/text v0.32.0 // indirect

require (
	github.com/hashicorp/go-retryablehttp v0.7.7 // indirect
	github.com/mattn/go-colorable v0.1.13 // indirect
	github.com/mattn/go-isatty v0.0.20 // indirect
	github.com/rs/zerolog v1.34.0 // indirect
	golang.org/x/sys v0.38.0 // indirect
	gopkg.in/natefinch/lumberjack.v2 v2.2.1 // indirect
)

require github.com/beckn-one/beckn-onix v0.0.0-00010101000000-000000000000

replace github.com/beckn-one/beckn-onix => ./upstream

// replace github.com/beckn-one/beckn-onix => ./
